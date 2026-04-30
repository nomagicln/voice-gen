use std::str::FromStr;

use crate::config::ConfigPaths;
use crate::models::{Result, VoiceGenError};
use crate::store::atomic::atomic_write;

#[derive(
    Debug, Clone, Copy, serde::Serialize, serde::Deserialize, PartialEq, Eq, PartialOrd, Ord,
)]
#[serde(rename_all = "lowercase")]
pub enum AudioFormat {
    Mp3,
    Flac,
    Pcm,
}

impl FromStr for AudioFormat {
    type Err = VoiceGenError;

    fn from_str(value: &str) -> Result<Self> {
        match value {
            "mp3" => Ok(Self::Mp3),
            "flac" => Ok(Self::Flac),
            "pcm" => Ok(Self::Pcm),
            _ => Err(VoiceGenError::InvalidInput(
                "format 必须是 mp3 / flac / pcm".to_string(),
            )),
        }
    }
}

impl std::fmt::Display for AudioFormat {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Mp3 => write!(f, "mp3"),
            Self::Flac => write!(f, "flac"),
            Self::Pcm => write!(f, "pcm"),
        }
    }
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct Session {
    pub voice: Option<String>,
    pub model: Option<String>,
    pub speed: Option<f64>,
    pub format: Option<AudioFormat>,
    pub emotion: Option<String>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionKey {
    Voice,
    Model,
    Speed,
    Format,
    Emotion,
    Language,
}

impl SessionKey {
    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "voice" => Ok(Self::Voice),
            "model" => Ok(Self::Model),
            "speed" => Ok(Self::Speed),
            "format" => Ok(Self::Format),
            "emotion" => Ok(Self::Emotion),
            "language" => Ok(Self::Language),
            _ => Err(VoiceGenError::InvalidInput(format!("未知 key: {value}"))),
        }
    }
}

impl Session {
    pub async fn load(paths: &ConfigPaths) -> Result<Self> {
        if !paths.session.exists() {
            return Ok(Self::default());
        }
        let raw = tokio::fs::read_to_string(&paths.session)
            .await
            .map_err(|e| VoiceGenError::io(Some(paths.session.clone()), e))?;
        Ok(serde_json::from_str(&raw).unwrap_or_default())
    }

    pub async fn save(&self, paths: &ConfigPaths) -> Result<()> {
        let json = serde_json::to_string_pretty(self)? + "\n";
        atomic_write(&paths.session, json).await
    }

    pub async fn set_key(paths: &ConfigPaths, key: SessionKey, value: &str) -> Result<()> {
        let mut session = Self::load(paths).await?;
        match key {
            SessionKey::Voice => session.voice = Some(value.to_string()),
            SessionKey::Model => session.model = Some(value.to_string()),
            SessionKey::Speed => {
                session.speed = Some(
                    value
                        .parse::<f64>()
                        .map_err(|_| VoiceGenError::InvalidInput("speed 必须是数字".to_string()))?,
                )
            }
            SessionKey::Format => session.format = Some(value.parse()?),
            SessionKey::Emotion => session.emotion = Some(value.to_string()),
            SessionKey::Language => session.language = Some(value.to_string()),
        }
        session.save(paths).await
    }

    pub async fn unset_key(paths: &ConfigPaths, key: SessionKey) -> Result<()> {
        let mut session = Self::load(paths).await?;
        match key {
            SessionKey::Voice => session.voice = None,
            SessionKey::Model => session.model = None,
            SessionKey::Speed => session.speed = None,
            SessionKey::Format => session.format = None,
            SessionKey::Emotion => session.emotion = None,
            SessionKey::Language => session.language = None,
        }
        session.save(paths).await
    }
}
