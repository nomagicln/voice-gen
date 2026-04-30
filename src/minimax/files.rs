use std::path::{Path, PathBuf};

use crate::minimax::MiniMaxClient;
use crate::models::payload::UploadedFile;
use crate::models::{Result, VoiceGenError};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct DownloadedFile {
    pub path: PathBuf,
    pub bytes: u64,
}

#[derive(Debug, serde::Deserialize)]
struct UploadResponse {
    file: UploadedFile,
}

pub async fn upload_file(
    client: &MiniMaxClient,
    file_path: &Path,
    purpose: &str,
) -> Result<UploadedFile> {
    if !file_path.exists() {
        return Err(VoiceGenError::InvalidInput(format!(
            "文件不存在: {}",
            file_path.display()
        )));
    }
    let bytes = tokio::fs::read(file_path)
        .await
        .map_err(|e| VoiceGenError::io(Some(file_path.to_path_buf()), e))?;
    let filename = file_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("sample")
        .to_string();
    let part = reqwest::multipart::Part::bytes(bytes).file_name(filename);
    let form = reqwest::multipart::Form::new()
        .text("purpose", purpose.to_string())
        .part("file", part);
    let response: UploadResponse = client.post_multipart("/v1/files/upload", form).await?;
    Ok(response.file)
}

pub async fn download_file_content(
    client: &MiniMaxClient,
    file_id: &str,
    output_path: &Path,
) -> Result<DownloadedFile> {
    let bytes = client
        .get_bytes("/v1/files/retrieve_content", &[("file_id", file_id)])
        .await?;
    if let Some(parent) = output_path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| VoiceGenError::io(Some(parent.to_path_buf()), e))?;
    }
    tokio::fs::write(output_path, &bytes)
        .await
        .map_err(|e| VoiceGenError::io(Some(output_path.to_path_buf()), e))?;
    Ok(DownloadedFile {
        path: output_path.to_path_buf(),
        bytes: bytes.len() as u64,
    })
}
