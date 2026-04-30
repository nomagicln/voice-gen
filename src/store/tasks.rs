use std::collections::HashMap;

use chrono::{DateTime, Duration, Utc};

use crate::config::ConfigPaths;
use crate::models::{Result, VoiceGenError};

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct TaskEvent {
    pub ts: Option<String>,
    pub event: String,
    pub task_id: Option<String>,
    pub file_id: Option<serde_json::Value>,
    pub voice_id: Option<String>,
    pub model: Option<String>,
    pub status: Option<String>,
    pub text_preview: Option<String>,
    pub output: Option<String>,
    pub bytes: Option<u64>,
    pub source: Option<String>,
    pub usage_characters: Option<u64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct TaskHistoryEntry {
    pub ts: Option<String>,
    pub event: String,
    pub status: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct AggregatedTask {
    pub task_id: String,
    pub first_ts: String,
    pub last_ts: String,
    pub event: String,
    pub file_id: Option<serde_json::Value>,
    pub voice_id: Option<String>,
    pub model: Option<String>,
    pub status: Option<String>,
    pub text_preview: Option<String>,
    pub output: Option<String>,
    pub bytes: Option<u64>,
    pub source: Option<String>,
    pub usage_characters: Option<u64>,
    pub error: Option<String>,
    pub history: Vec<TaskHistoryEntry>,
}

pub async fn append_task_event(paths: &ConfigPaths, mut event: TaskEvent) -> Result<()> {
    if event.ts.is_none() {
        event.ts = Some(Utc::now().to_rfc3339());
    }
    if let Some(parent) = paths.tasks.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| VoiceGenError::io(Some(parent.to_path_buf()), e))?;
    }

    let mut line = serde_json::to_string(&event)?;
    line.push('\n');

    use tokio::io::AsyncWriteExt;
    let mut file = tokio::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&paths.tasks)
        .await
        .map_err(|e| VoiceGenError::io(Some(paths.tasks.clone()), e))?;
    file.write_all(line.as_bytes())
        .await
        .map_err(|e| VoiceGenError::io(Some(paths.tasks.clone()), e))?;
    Ok(())
}

pub async fn read_task_events(paths: &ConfigPaths) -> Result<Vec<TaskEvent>> {
    if !paths.tasks.exists() {
        return Ok(Vec::new());
    }
    let raw = tokio::fs::read_to_string(&paths.tasks)
        .await
        .map_err(|e| VoiceGenError::io(Some(paths.tasks.clone()), e))?;
    let mut events = Vec::new();
    for line in raw.lines() {
        if line.trim().is_empty() {
            continue;
        }
        if let Ok(event) = serde_json::from_str::<TaskEvent>(line) {
            events.push(event);
        }
    }
    Ok(events)
}

pub fn aggregate_tasks(events: Vec<TaskEvent>) -> Vec<AggregatedTask> {
    let mut by_id: HashMap<String, AggregatedTask> = HashMap::new();

    for event in events {
        let Some(task_id) = event.task_id.clone() else {
            continue;
        };
        let row = by_id
            .entry(task_id.clone())
            .or_insert_with(|| AggregatedTask {
                task_id,
                first_ts: String::new(),
                last_ts: String::new(),
                event: event.event.clone(),
                file_id: None,
                voice_id: None,
                model: None,
                status: None,
                text_preview: None,
                output: None,
                bytes: None,
                source: None,
                usage_characters: None,
                error: None,
                history: Vec::new(),
            });

        if let Some(ts) = event.ts.as_ref().filter(|v| !v.is_empty()) {
            if row.first_ts.is_empty() {
                row.first_ts = ts.clone();
            }
            row.last_ts = ts.clone();
        }
        if !event.event.is_empty() {
            row.event = event.event.clone();
        }
        assign_non_empty(&mut row.file_id, event.file_id.clone());
        assign_non_empty(&mut row.voice_id, event.voice_id.clone());
        assign_non_empty(&mut row.model, event.model.clone());
        assign_non_empty(&mut row.status, event.status.clone());
        assign_non_empty(&mut row.text_preview, event.text_preview.clone());
        assign_non_empty(&mut row.output, event.output.clone());
        assign_non_empty(&mut row.bytes, event.bytes);
        assign_non_empty(&mut row.source, event.source.clone());
        assign_non_empty(&mut row.usage_characters, event.usage_characters);
        assign_non_empty(&mut row.error, event.error.clone());

        row.history.push(TaskHistoryEntry {
            ts: event.ts,
            event: event.event,
            status: event.status,
        });
    }

    let mut rows = by_id.into_values().collect::<Vec<_>>();
    rows.sort_by(|a, b| b.first_ts.cmp(&a.first_ts));
    rows
}

pub async fn list_unfinished_recent(paths: &ConfigPaths) -> Result<Vec<AggregatedTask>> {
    let cutoff = Utc::now() - Duration::hours(9);
    let rows = aggregate_tasks(read_task_events(paths).await?);
    Ok(rows
        .into_iter()
        .filter(|row| {
            matches!(
                row.status
                    .as_deref()
                    .map(str::to_ascii_lowercase)
                    .as_deref(),
                Some("submitted" | "processing" | "polling")
            ) && parse_ts(&row.last_ts)
                .or_else(|| parse_ts(&row.first_ts))
                .map(|ts| ts >= cutoff)
                .unwrap_or(false)
        })
        .collect())
}

fn assign_non_empty<T>(slot: &mut Option<T>, value: Option<T>)
where
    T: IsEmptyValue,
{
    if value.as_ref().map(|v| !v.is_empty_value()).unwrap_or(false) {
        *slot = value;
    }
}

trait IsEmptyValue {
    fn is_empty_value(&self) -> bool;
}

impl IsEmptyValue for String {
    fn is_empty_value(&self) -> bool {
        self.is_empty()
    }
}

impl IsEmptyValue for u64 {
    fn is_empty_value(&self) -> bool {
        false
    }
}

impl IsEmptyValue for serde_json::Value {
    fn is_empty_value(&self) -> bool {
        self.is_null()
    }
}

fn parse_ts(value: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|dt| dt.with_timezone(&Utc))
}
