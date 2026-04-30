use std::path::PathBuf;

use chrono::Utc;
use uuid::Uuid;

use crate::config::ConfigPaths;
use crate::models::{Result, VoiceGenError};
use crate::store::atomic::atomic_write;

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct BatchItem {
    pub input: PathBuf,
    pub output: PathBuf,
    pub status: String,
    pub task_id: Option<String>,
    pub file_id: Option<serde_json::Value>,
    pub bytes: Option<u64>,
    pub error: Option<String>,
    #[serde(rename = "startedAt")]
    pub started_at: Option<String>,
    #[serde(rename = "finishedAt")]
    pub finished_at: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct BatchState {
    pub id: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    #[serde(rename = "inputDir")]
    pub input_dir: PathBuf,
    #[serde(rename = "outputDir")]
    pub output_dir: PathBuf,
    pub voice: Option<String>,
    pub model: Option<String>,
    pub concurrency: Option<usize>,
    pub overwrite: Option<bool>,
    #[serde(rename = "continueOnError")]
    pub continue_on_error: Option<bool>,
    pub items: Vec<BatchItem>,
}

pub async fn save_batch(paths: &ConfigPaths, batch: &BatchState) -> Result<()> {
    let json = serde_json::to_string_pretty(batch)? + "\n";
    atomic_write(&batch_path(paths, &batch.id), json).await
}

pub async fn load_batch(paths: &ConfigPaths, id: &str) -> Result<Option<BatchState>> {
    let path = batch_path(paths, id);
    if !path.exists() {
        return Ok(None);
    }
    let raw = tokio::fs::read_to_string(&path)
        .await
        .map_err(|e| VoiceGenError::io(Some(path), e))?;
    Ok(serde_json::from_str(&raw).ok())
}

pub async fn list_open_batches(paths: &ConfigPaths) -> Result<Vec<String>> {
    if !paths.batch_dir.exists() {
        return Ok(Vec::new());
    }
    let mut dir = tokio::fs::read_dir(&paths.batch_dir)
        .await
        .map_err(|e| VoiceGenError::io(Some(paths.batch_dir.clone()), e))?;
    let mut ids = Vec::new();
    while let Some(entry) = dir
        .next_entry()
        .await
        .map_err(|e| VoiceGenError::io(Some(paths.batch_dir.clone()), e))?
    {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) == Some("json") {
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                ids.push(stem.to_string());
            }
        }
    }
    ids.sort();
    Ok(ids)
}

pub async fn delete_batch(paths: &ConfigPaths, id: &str) -> Result<()> {
    let path = batch_path(paths, id);
    if path.exists() {
        tokio::fs::remove_file(&path)
            .await
            .map_err(|e| VoiceGenError::io(Some(path), e))?;
    }
    Ok(())
}

pub fn new_batch_id() -> String {
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let suffix = Uuid::new_v4().simple().to_string();
    format!("{stamp}-{}", &suffix[..8])
}

fn batch_path(paths: &ConfigPaths, id: &str) -> PathBuf {
    paths.batch_dir.join(format!("{id}.json"))
}
