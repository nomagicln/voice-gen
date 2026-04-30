use tokio::process::Command;

use crate::audio::ffmpeg::resolve_ffmpeg;
use crate::models::{Result, VoiceGenError};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct Device {
    pub index: usize,
    pub name: String,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct DeviceList {
    pub audio: Vec<Device>,
    pub video: Vec<Device>,
}

pub fn parse_device_list(text: &str) -> DeviceList {
    let mut audio = Vec::new();
    let mut video = Vec::new();
    let mut mode: Option<&str> = None;

    for line in text.lines() {
        if line
            .to_ascii_lowercase()
            .contains("avfoundation video devices")
        {
            mode = Some("video");
            continue;
        }
        if line
            .to_ascii_lowercase()
            .contains("avfoundation audio devices")
        {
            mode = Some("audio");
            continue;
        }
        let Some(start) = line.rfind('[') else {
            continue;
        };
        let Some(end) = line[start + 1..].find(']') else {
            continue;
        };
        let end = start + 1 + end;
        let Ok(index) = line[start + 1..end].parse::<usize>() else {
            continue;
        };
        let name = line[end + 1..].trim();
        if name.is_empty() {
            continue;
        }
        match mode {
            Some("audio") => audio.push(Device {
                index,
                name: name.to_string(),
            }),
            Some("video") => video.push(Device {
                index,
                name: name.to_string(),
            }),
            _ => {}
        }
    }

    DeviceList { audio, video }
}

pub async fn list_devices() -> Result<DeviceList> {
    let output = Command::new(resolve_ffmpeg())
        .args([
            "-hide_banner",
            "-f",
            "avfoundation",
            "-list_devices",
            "true",
            "-i",
            "",
        ])
        .output()
        .await
        .map_err(|e| VoiceGenError::Ffmpeg(format!("无法运行 ffmpeg: {e}")))?;
    Ok(parse_device_list(&String::from_utf8_lossy(&output.stderr)))
}
