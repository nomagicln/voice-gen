pub mod client;
pub mod files;
pub mod t2a;
pub mod voice;

pub use client::MiniMaxClient;
pub use files::{download_file_content, upload_file, DownloadedFile};
pub use t2a::{create_t2a_task, query_t2a_task, T2ACreateResponse, T2AQueryResponse};
pub use voice::{clone_voice, list_voices, CloneVoiceArgs, CloneVoiceResponse};
