use crate::minimax::MiniMaxClient;
use crate::models::payload::ListVoicesResponse;
use crate::models::Result;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct CloneVoiceArgs {
    pub file_id: serde_json::Value,
    pub voice_id: String,
    pub model: Option<String>,
    pub preview_text: Option<String>,
    pub noise_reduction: Option<bool>,
    pub volume_normalization: Option<bool>,
}

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct CloneVoiceResponse {
    pub voice_id: Option<String>,
    pub demo_audio: Option<String>,
    #[serde(flatten)]
    pub extra: serde_json::Map<String, serde_json::Value>,
}

pub async fn list_voices(client: &MiniMaxClient, voice_type: &str) -> Result<ListVoicesResponse> {
    client
        .post_json(
            "/v1/get_voice",
            &serde_json::json!({ "voice_type": voice_type }),
        )
        .await
}

pub async fn clone_voice(
    client: &MiniMaxClient,
    args: CloneVoiceArgs,
) -> Result<CloneVoiceResponse> {
    let mut payload = serde_json::json!({
        "file_id": args.file_id,
        "voice_id": args.voice_id,
        "need_noise_reduction": args.noise_reduction.unwrap_or(true),
        "need_volume_normalization": args.volume_normalization.unwrap_or(true),
    });

    if let Some(preview) = args.preview_text {
        payload["text"] = serde_json::Value::String(preview);
        payload["model"] =
            serde_json::Value::String(args.model.unwrap_or_else(|| "speech-2.8-hd".to_string()));
    }

    client.post_json("/v1/voice_clone", &payload).await
}
