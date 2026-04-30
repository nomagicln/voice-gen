use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use chrono::Utc;

use crate::config::{migrate_dotenv, AppConfig, ConfigPaths, Session};
use crate::minimax::{
    clone_voice as minimax_clone_voice, create_t2a_task, download_file_content, list_voices,
    query_t2a_task, upload_file, CloneVoiceArgs, CloneVoiceResponse, MiniMaxClient,
};
use crate::models::{
    build_t2a_payload, BatchRequest, BatchResult, CloneVoiceRequest, ListVoicesResponse,
    RecordRequest, RecordResult, Result, SynthRequest, SynthResult, VoiceGenError, VoiceGenEvent,
};
use crate::store::batch::{delete_batch, new_batch_id, save_batch, BatchItem, BatchState};
use crate::store::tasks::{
    aggregate_tasks, append_task_event, read_task_events, AggregatedTask, TaskEvent,
};

#[derive(Debug, Clone)]
pub struct VoiceGenConfig {
    pub api_key: String,
    pub base_url: String,
    pub paths: ConfigPaths,
    pub poll_interval_ms: u64,
    pub timeout_ms: u64,
}

#[derive(Debug, Clone)]
pub struct VoiceGen {
    client: MiniMaxClient,
    paths: ConfigPaths,
    poll_interval: Duration,
    timeout: Duration,
}

impl VoiceGen {
    pub fn new(config: VoiceGenConfig) -> Self {
        Self {
            client: MiniMaxClient::new(config.api_key, config.base_url),
            paths: config.paths,
            poll_interval: Duration::from_millis(config.poll_interval_ms),
            timeout: Duration::from_millis(config.timeout_ms),
        }
    }

    pub async fn from_default_store() -> Result<Self> {
        let paths = ConfigPaths::default();
        let cwd = std::env::current_dir().map_err(VoiceGenError::from)?;
        let _ = migrate_dotenv(&paths, &cwd).await?;
        let config = AppConfig::load(&paths).await?;
        let api_key = config.api_key.ok_or(VoiceGenError::ConfigMissing)?;
        Ok(Self::new(VoiceGenConfig {
            api_key,
            base_url: config
                .base_url
                .unwrap_or_else(|| "https://api.minimaxi.com".to_string()),
            paths,
            poll_interval_ms: 2_000,
            timeout_ms: 10 * 60 * 1_000,
        }))
    }

    pub fn paths(&self) -> &ConfigPaths {
        &self.paths
    }

    pub async fn synth_text<F>(&self, request: SynthRequest, mut on_event: F) -> Result<SynthResult>
    where
        F: FnMut(VoiceGenEvent) + Send,
    {
        let session = Session::load(&self.paths).await?;
        let payload = build_t2a_payload(&request, &session)?;
        let output = request.output.clone().unwrap_or_else(default_synth_output);
        if let Some(parent) = output.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| VoiceGenError::io(Some(parent.to_path_buf()), e))?;
        }

        let created = create_t2a_task(&self.client, &payload).await?;
        append_task_event(
            &self.paths,
            TaskEvent {
                event: "create".to_string(),
                task_id: Some(created.task_id.clone()),
                file_id: Some(serde_json::Value::String(created.file_id.clone())),
                voice_id: Some(payload.voice_setting.voice_id.clone()),
                model: Some(payload.model.clone()),
                text_preview: payload.text.as_ref().map(|text| preview(text, 80)),
                usage_characters: created.usage_characters,
                status: Some("submitted".to_string()),
                ..Default::default()
            },
        )
        .await?;
        on_event(VoiceGenEvent::SynthCreated {
            task_id: created.task_id.clone(),
            file_id: serde_json::Value::String(created.file_id.clone()),
            voice_id: payload.voice_setting.voice_id.clone(),
        });

        let started = Instant::now();
        let mut poll_count = 0_u64;
        let final_file_id = loop {
            if started.elapsed() > self.timeout {
                append_task_event(
                    &self.paths,
                    TaskEvent {
                        event: "wait".to_string(),
                        task_id: Some(created.task_id.clone()),
                        status: Some("failed".to_string()),
                        error: Some("timeout".to_string()),
                        ..Default::default()
                    },
                )
                .await?;
                return Err(VoiceGenError::Timeout);
            }

            let status = query_t2a_task(&self.client, &created.task_id).await?;
            poll_count += 1;
            append_task_event(
                &self.paths,
                TaskEvent {
                    event: "query".to_string(),
                    task_id: Some(created.task_id.clone()),
                    status: Some(status.status.clone()),
                    file_id: status
                        .file_id
                        .as_ref()
                        .map(|file_id| serde_json::Value::String(file_id.clone())),
                    ..Default::default()
                },
            )
            .await?;
            on_event(VoiceGenEvent::SynthPolling {
                task_id: created.task_id.clone(),
                poll_count,
                status: status.status.clone(),
            });

            match status.status.to_ascii_lowercase().as_str() {
                "success" => break status.file_id.unwrap_or_else(|| created.file_id.clone()),
                "failed" | "expired" => {
                    return Err(VoiceGenError::TaskFailed(format!(
                        "任务 {} {}",
                        created.task_id, status.status
                    )))
                }
                _ => tokio::time::sleep(self.poll_interval).await,
            }
        };

        let downloaded = download_file_content(&self.client, &final_file_id, &output).await?;
        append_task_event(
            &self.paths,
            TaskEvent {
                event: "download".to_string(),
                task_id: Some(created.task_id.clone()),
                file_id: Some(serde_json::Value::String(final_file_id)),
                output: Some(downloaded.path.display().to_string()),
                bytes: Some(downloaded.bytes),
                status: Some("downloaded".to_string()),
                ..Default::default()
            },
        )
        .await?;
        on_event(VoiceGenEvent::SynthDownloaded {
            task_id: created.task_id.clone(),
            output: downloaded.path.clone(),
            bytes: downloaded.bytes,
        });

        Ok(SynthResult {
            task_id: created.task_id,
            output: downloaded.path,
            status: "success".to_string(),
        })
    }

    pub async fn batch_synth<F>(
        &self,
        request: BatchRequest,
        mut on_event: F,
    ) -> Result<BatchResult>
    where
        F: FnMut(VoiceGenEvent) + Send,
    {
        tokio::fs::create_dir_all(&request.output_dir)
            .await
            .map_err(|e| VoiceGenError::io(Some(request.output_dir.clone()), e))?;

        let mut files = std::fs::read_dir(&request.input_dir)
            .map_err(|e| VoiceGenError::io(Some(request.input_dir.clone()), e))?
            .filter_map(|entry| entry.ok().map(|entry| entry.path()))
            .filter(|path| path.is_file() && matches_pattern(path, &request.pattern))
            .collect::<Vec<_>>();
        files.sort();

        let id = new_batch_id();
        let total = files.len();
        let mut state = BatchState {
            id: id.clone(),
            started_at: Utc::now().to_rfc3339(),
            finished_at: None,
            input_dir: request.input_dir.clone(),
            output_dir: request.output_dir.clone(),
            voice: request.voice.clone(),
            model: request.model.clone(),
            concurrency: Some(request.concurrency.max(1)),
            overwrite: Some(request.overwrite),
            continue_on_error: Some(request.continue_on_error),
            items: files
                .iter()
                .map(|path| BatchItem {
                    input: path.clone(),
                    output: request.output_dir.join(format!(
                        "{}.mp3",
                        path.file_stem().and_then(|s| s.to_str()).unwrap_or("item")
                    )),
                    status: "pending".to_string(),
                    ..Default::default()
                })
                .collect(),
        };
        save_batch(&self.paths, &state).await?;
        on_event(VoiceGenEvent::BatchStarted {
            id: id.clone(),
            total,
        });

        for idx in 0..state.items.len() {
            let input = state.items[idx].input.clone();
            let output = state.items[idx].output.clone();
            if output.exists() && !request.overwrite {
                state.items[idx].status = "skipped".to_string();
                save_batch(&self.paths, &state).await?;
                on_event(batch_item_event(&state, idx));
                continue;
            }

            state.items[idx].status = "submitted".to_string();
            state.items[idx].started_at = Some(Utc::now().to_rfc3339());
            save_batch(&self.paths, &state).await?;
            on_event(batch_item_event(&state, idx));

            let result = self.run_batch_item(&request, &input, &output).await;
            match result {
                Ok((task_id, bytes)) => {
                    state.items[idx].status = "success".to_string();
                    state.items[idx].task_id = Some(task_id);
                    state.items[idx].bytes = Some(bytes);
                    state.items[idx].finished_at = Some(Utc::now().to_rfc3339());
                }
                Err(error) => {
                    state.items[idx].status = "failed".to_string();
                    state.items[idx].error = Some(error.to_string());
                    state.items[idx].finished_at = Some(Utc::now().to_rfc3339());
                    save_batch(&self.paths, &state).await?;
                    on_event(batch_item_event(&state, idx));
                    if !request.continue_on_error {
                        return Err(error);
                    }
                    continue;
                }
            }
            save_batch(&self.paths, &state).await?;
            on_event(batch_item_event(&state, idx));
        }

        state.finished_at = Some(Utc::now().to_rfc3339());
        save_batch(&self.paths, &state).await?;

        let ok = state
            .items
            .iter()
            .filter(|item| item.status == "success")
            .count();
        let failed = state
            .items
            .iter()
            .filter(|item| item.status == "failed")
            .count();
        let skipped = state
            .items
            .iter()
            .filter(|item| item.status == "skipped")
            .count();
        if failed == 0 {
            delete_batch(&self.paths, &id).await?;
        }
        on_event(VoiceGenEvent::BatchFinished {
            id: id.clone(),
            ok,
            failed,
            skipped,
            total,
        });

        Ok(BatchResult {
            id,
            ok,
            failed,
            skipped,
            total,
        })
    }

    async fn run_batch_item(
        &self,
        request: &BatchRequest,
        input: &Path,
        output: &Path,
    ) -> Result<(String, u64)> {
        let raw = tokio::fs::read_to_string(input)
            .await
            .map_err(|e| VoiceGenError::io(Some(input.to_path_buf()), e))?;
        let mut payload: crate::models::T2APayload = serde_json::from_str(&raw)?;
        if let Some(voice) = &request.voice {
            payload.voice_setting.voice_id = voice.clone();
        }
        if payload.model.is_empty() {
            if let Some(model) = &request.model {
                payload.model = model.clone();
            }
        }

        let created = create_t2a_task(&self.client, &payload).await?;
        let started = Instant::now();
        let final_file_id = loop {
            if started.elapsed() > self.timeout {
                return Err(VoiceGenError::Timeout);
            }
            let status = query_t2a_task(&self.client, &created.task_id).await?;
            match status.status.to_ascii_lowercase().as_str() {
                "success" => break status.file_id.unwrap_or_else(|| created.file_id.clone()),
                "failed" | "expired" => {
                    return Err(VoiceGenError::TaskFailed(format!(
                        "任务 {} {}",
                        created.task_id, status.status
                    )))
                }
                _ => tokio::time::sleep(self.poll_interval).await,
            }
        };

        let downloaded = download_file_content(&self.client, &final_file_id, output).await?;
        append_task_event(
            &self.paths,
            TaskEvent {
                event: "download".to_string(),
                task_id: Some(created.task_id.clone()),
                file_id: Some(serde_json::Value::String(final_file_id)),
                output: Some(downloaded.path.display().to_string()),
                bytes: Some(downloaded.bytes),
                source: Some(input.display().to_string()),
                status: Some("downloaded".to_string()),
                ..Default::default()
            },
        )
        .await?;
        Ok((created.task_id, downloaded.bytes))
    }

    pub async fn voices(&self) -> Result<ListVoicesResponse> {
        list_voices(&self.client, "all").await
    }

    pub async fn clone_voice<F>(
        &self,
        request: CloneVoiceRequest,
        mut on_event: F,
    ) -> Result<CloneVoiceResponse>
    where
        F: FnMut(VoiceGenEvent) + Send,
    {
        on_event(VoiceGenEvent::UploadStarted {
            path: request.sample.clone(),
        });
        let uploaded = upload_file(&self.client, &request.sample, "voice_clone").await?;
        on_event(VoiceGenEvent::UploadFinished {
            file_id: uploaded.file_id.clone(),
            bytes: uploaded.bytes,
        });
        on_event(VoiceGenEvent::CloneStarted {
            voice_id: request.voice.clone(),
        });
        let cloned = minimax_clone_voice(
            &self.client,
            CloneVoiceArgs {
                file_id: uploaded.file_id,
                voice_id: request.voice.clone(),
                model: request.model,
                preview_text: request.preview,
                noise_reduction: request.noise_reduction,
                volume_normalization: request.volume_normalization,
            },
        )
        .await?;
        on_event(VoiceGenEvent::CloneFinished {
            voice_id: request.voice,
            demo_audio: cloned.demo_audio.clone(),
        });
        Ok(cloned)
    }

    pub async fn tasks(&self) -> Result<Vec<AggregatedTask>> {
        Ok(aggregate_tasks(read_task_events(&self.paths).await?))
    }

    pub async fn record<F>(&self, request: RecordRequest, on_event: F) -> Result<RecordResult>
    where
        F: FnMut(VoiceGenEvent) + Send,
    {
        crate::audio::record::record(request, on_event).await
    }
}

fn default_synth_output() -> PathBuf {
    PathBuf::from(format!(
        "output/synth-{}.mp3",
        Utc::now().timestamp_millis()
    ))
}

fn preview(text: &str, max_chars: usize) -> String {
    text.chars().take(max_chars).collect()
}

fn matches_pattern(path: &Path, pattern: &str) -> bool {
    let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
        return false;
    };
    if pattern == "*" {
        return true;
    }
    if let Some(suffix) = pattern.strip_prefix('*') {
        return name.ends_with(suffix);
    }
    name == pattern
}

fn batch_item_event(state: &BatchState, idx: usize) -> VoiceGenEvent {
    let item = &state.items[idx];
    VoiceGenEvent::BatchItemChanged {
        id: state.id.clone(),
        index: idx,
        total: state.items.len(),
        input: item.input.clone(),
        output: item.output.clone(),
        status: item.status.clone(),
        task_id: item.task_id.clone(),
    }
}
