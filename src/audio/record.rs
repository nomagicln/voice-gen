use std::process::Stdio;
use std::time::Instant;

use tokio::io::AsyncReadExt;
use tokio::process::Command;

use crate::audio::ffmpeg::resolve_ffmpeg;
use crate::models::{RecordRequest, RecordResult, Result, VoiceGenError, VoiceGenEvent};

pub async fn record<F>(request: RecordRequest, mut on_event: F) -> Result<RecordResult>
where
    F: FnMut(VoiceGenEvent) + Send,
{
    if let Some(parent) = request.output.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| VoiceGenError::io(Some(parent.to_path_buf()), e))?;
    }
    if request.output.exists() {
        tokio::fs::remove_file(&request.output)
            .await
            .map_err(|e| VoiceGenError::io(Some(request.output.clone()), e))?;
    }

    on_event(VoiceGenEvent::RecordingStarted {
        output: request.output.clone(),
        duration_sec: request.duration_sec,
        device_index: request.device_index,
    });

    let mut child = Command::new(resolve_ffmpeg())
        .args([
            "-hide_banner",
            "-loglevel",
            "warning",
            "-f",
            "avfoundation",
            "-i",
            &format!(":{}", request.device_index),
            "-ac",
            &request.channels.to_string(),
            "-ar",
            &request.sample_rate.to_string(),
            "-t",
            &request.duration_sec.to_string(),
        ])
        .arg(&request.output)
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| VoiceGenError::Ffmpeg(format!("无法运行 ffmpeg: {e}")))?;

    let mut stderr = child.stderr.take();
    let started = Instant::now();
    let status = loop {
        tokio::select! {
            status = child.wait() => {
                break status.map_err(|e| VoiceGenError::Ffmpeg(format!("ffmpeg wait failed: {e}")))?;
            }
            _ = tokio::time::sleep(std::time::Duration::from_millis(250)) => {
                let elapsed = started.elapsed().as_secs_f64().min(request.duration_sec);
                on_event(VoiceGenEvent::RecordingProgress {
                    elapsed_sec: elapsed,
                    duration_sec: request.duration_sec,
                });
            }
        }
    };

    let mut stderr_text = String::new();
    if let Some(mut stderr) = stderr.take() {
        let _ = stderr.read_to_string(&mut stderr_text).await;
    }

    if !status.success() && status.code() != Some(255) {
        let hint = if stderr_text.contains("Input") || status.code() == Some(234) {
            "\n（提示：avfoundation 输入设备打开失败。voice-gen record --list-devices 列出可用设备，再用 --device <索引>。macOS 首次需在系统设置 → 隐私 → 麦克风里授予权限。）"
        } else {
            ""
        };
        return Err(VoiceGenError::Ffmpeg(format!(
            "ffmpeg 退出码 {:?}{}",
            status.code(),
            hint
        )));
    }

    let meta = tokio::fs::metadata(&request.output)
        .await
        .map_err(|e| VoiceGenError::io(Some(request.output.clone()), e))?;
    on_event(VoiceGenEvent::RecordingFinished {
        output: request.output.clone(),
        bytes: meta.len(),
    });
    Ok(RecordResult {
        path: request.output,
        bytes: meta.len(),
        duration_requested: request.duration_sec,
    })
}
