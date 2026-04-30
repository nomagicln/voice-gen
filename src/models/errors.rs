use std::path::PathBuf;

pub type Result<T> = std::result::Result<T, VoiceGenError>;

#[derive(Debug, thiserror::Error)]
pub enum VoiceGenError {
    #[error("MINIMAX_API_KEY 未配置；先运行: voice-gen auth set --api-key sk-...")]
    ConfigMissing,
    #[error("{0}")]
    InvalidInput(String),
    #[error("HTTP error: {0}")]
    Http(String),
    #[error("MiniMax error {code}: {message}")]
    MiniMax { code: i64, message: String },
    #[error("I/O error at {path:?}: {source}")]
    Io {
        path: Option<PathBuf>,
        #[source]
        source: std::io::Error,
    },
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("task timed out")]
    Timeout,
    #[error("ffmpeg error: {0}")]
    Ffmpeg(String),
    #[error("task failed: {0}")]
    TaskFailed(String),
    #[error("batch failed: {0}")]
    BatchFailed(String),
}

impl VoiceGenError {
    pub fn io(path: impl Into<Option<PathBuf>>, source: std::io::Error) -> Self {
        Self::Io {
            path: path.into(),
            source,
        }
    }
}

impl From<std::io::Error> for VoiceGenError {
    fn from(source: std::io::Error) -> Self {
        Self::Io { path: None, source }
    }
}
