use crate::minimax::MiniMaxClient;
use crate::models::payload::T2APayload;
use crate::models::{Result, VoiceGenError};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct T2ACreateResponse {
    pub task_id: String,
    pub file_id: String,
    pub usage_characters: Option<u64>,
    pub base_resp: Option<serde_json::Value>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct T2AQueryResponse {
    pub task_id: String,
    pub status: String,
    pub file_id: Option<String>,
    pub base_resp: Option<serde_json::Value>,
}

pub async fn create_t2a_task(
    client: &MiniMaxClient,
    payload: &T2APayload,
) -> Result<T2ACreateResponse> {
    if payload.model.is_empty() {
        return Err(VoiceGenError::InvalidInput(
            "payload.model 必填".to_string(),
        ));
    }
    if payload.voice_setting.voice_id.is_empty() {
        return Err(VoiceGenError::InvalidInput(
            "payload.voice_setting.voice_id 必填".to_string(),
        ));
    }
    if payload.text.is_none() && payload.text_file_id.is_none() {
        return Err(VoiceGenError::InvalidInput(
            "payload 需要 text 或 text_file_id".to_string(),
        ));
    }
    client.post_json("/v1/t2a_async_v2", payload).await
}

pub async fn query_t2a_task(client: &MiniMaxClient, task_id: &str) -> Result<T2AQueryResponse> {
    client
        .get_json("/v1/query/t2a_async_query_v2", &[("task_id", task_id)])
        .await
}
