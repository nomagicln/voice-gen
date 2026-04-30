use std::path::PathBuf;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum VoiceGenEvent {
    RecordingStarted {
        output: PathBuf,
        duration_sec: f64,
        device_index: usize,
    },
    RecordingProgress {
        elapsed_sec: f64,
        duration_sec: f64,
    },
    RecordingFinished {
        output: PathBuf,
        bytes: u64,
    },
    UploadStarted {
        path: PathBuf,
    },
    UploadFinished {
        file_id: serde_json::Value,
        bytes: u64,
    },
    CloneStarted {
        voice_id: String,
    },
    CloneFinished {
        voice_id: String,
        demo_audio: Option<String>,
    },
    SynthCreated {
        task_id: String,
        file_id: serde_json::Value,
        voice_id: String,
    },
    SynthPolling {
        task_id: String,
        poll_count: u64,
        status: String,
    },
    SynthDownloaded {
        task_id: String,
        output: PathBuf,
        bytes: u64,
    },
    BatchStarted {
        id: String,
        total: usize,
    },
    BatchItemChanged {
        id: String,
        index: usize,
        total: usize,
        input: PathBuf,
        output: PathBuf,
        status: String,
        task_id: Option<String>,
    },
    BatchFinished {
        id: String,
        ok: usize,
        failed: usize,
        skipped: usize,
        total: usize,
    },
}
