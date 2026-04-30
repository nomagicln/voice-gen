use std::path::PathBuf;

use crate::config::{AudioFormat, Session};
use crate::models::{Result, VoiceGenError};

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct SynthRequest {
    pub text: Option<String>,
    pub text_file: Option<PathBuf>,
    pub text_file_id: Option<u64>,
    pub voice: Option<String>,
    pub output: Option<PathBuf>,
    pub speed: Option<f64>,
    pub pitch: Option<f64>,
    pub vol: Option<f64>,
    pub emotion: Option<String>,
    pub format: Option<AudioFormat>,
    pub rate: Option<u32>,
    pub bitrate: Option<u32>,
    pub channels: Option<u32>,
    pub model: Option<String>,
    pub language_boost: Option<String>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct BatchRequest {
    pub input_dir: PathBuf,
    pub output_dir: PathBuf,
    pub voice: Option<String>,
    pub model: Option<String>,
    pub concurrency: usize,
    pub overwrite: bool,
    pub continue_on_error: bool,
    pub pattern: String,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct CloneVoiceRequest {
    pub sample: PathBuf,
    pub voice: String,
    pub preview: Option<String>,
    pub model: Option<String>,
    pub noise_reduction: Option<bool>,
    pub volume_normalization: Option<bool>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct RecordRequest {
    pub output: PathBuf,
    pub duration_sec: f64,
    pub device_index: usize,
    pub sample_rate: u32,
    pub channels: u32,
}

impl Default for RecordRequest {
    fn default() -> Self {
        Self {
            output: PathBuf::new(),
            duration_sec: 60.0,
            device_index: 0,
            sample_rate: 44_100,
            channels: 1,
        }
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct SynthResult {
    pub task_id: String,
    pub output: PathBuf,
    pub status: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct BatchResult {
    pub id: String,
    pub ok: usize,
    pub failed: usize,
    pub skipped: usize,
    pub total: usize,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct RecordResult {
    pub path: PathBuf,
    pub bytes: u64,
    pub duration_requested: f64,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct UploadedFile {
    pub file_id: serde_json::Value,
    pub bytes: u64,
    pub filename: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct VoiceEntry {
    pub voice_id: String,
    pub voice_name: Option<String>,
    pub description: Option<Vec<String>>,
    pub created_time: Option<String>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct ListVoicesResponse {
    pub system_voice: Option<Vec<VoiceEntry>>,
    pub voice_cloning: Option<Vec<VoiceEntry>>,
    pub voice_generation: Option<Vec<VoiceEntry>>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct T2APayload {
    pub model: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language_boost: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text_file_id: Option<u64>,
    pub voice_setting: VoiceSetting,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_setting: Option<AudioSetting>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct VoiceSetting {
    pub voice_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vol: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pitch: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub emotion: Option<String>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct AudioSetting {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_sample_rate: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bitrate: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel: Option<u32>,
}

pub fn build_t2a_payload(request: &SynthRequest, session: &Session) -> Result<T2APayload> {
    let voice = request
        .voice
        .clone()
        .or_else(|| session.voice.clone())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            VoiceGenError::InvalidInput(
                "需要 voice：传 --voice、在请求中指定或先 voice-gen use voice <id>".to_string(),
            )
        })?;

    let model = request
        .model
        .clone()
        .or_else(|| session.model.clone())
        .unwrap_or_else(|| "speech-2.8-hd".to_string());

    let text = if let Some(text) = request.text.clone() {
        Some(text)
    } else if let Some(path) = &request.text_file {
        Some(
            std::fs::read_to_string(path)
                .map_err(|e| VoiceGenError::io(Some(path.to_path_buf()), e))?,
        )
    } else {
        None
    };

    if text.is_none() && request.text_file_id.is_none() {
        return Err(VoiceGenError::InvalidInput(
            "需要 text、--text-file 或 text_file_id".to_string(),
        ));
    }

    let mut audio_setting = AudioSetting::default();
    audio_setting.format = request
        .format
        .or(session.format)
        .map(|format| format.to_string());
    audio_setting.audio_sample_rate = request.rate;
    audio_setting.bitrate = request.bitrate;
    audio_setting.channel = request.channels;

    Ok(T2APayload {
        model,
        language_boost: request
            .language_boost
            .clone()
            .or_else(|| session.language.clone()),
        text,
        text_file_id: request.text_file_id,
        voice_setting: VoiceSetting {
            voice_id: voice,
            speed: request.speed.or(session.speed),
            vol: request.vol,
            pitch: request.pitch,
            emotion: request.emotion.clone().or_else(|| session.emotion.clone()),
        },
        audio_setting: if audio_setting.format.is_some()
            || audio_setting.audio_sample_rate.is_some()
            || audio_setting.bitrate.is_some()
            || audio_setting.channel.is_some()
        {
            Some(audio_setting)
        } else {
            None
        },
    })
}
