use httpmock::prelude::*;
use serde_json::json;
use tempfile::tempdir;
use voice_gen::minimax::{
    clone_voice, create_t2a_task, download_file_content, list_voices, query_t2a_task, upload_file,
    CloneVoiceArgs, MiniMaxClient,
};
use voice_gen::models::payload::{T2APayload, VoiceSetting};

fn client(server: &MockServer) -> MiniMaxClient {
    MiniMaxClient::new("sk-test".to_string(), server.base_url())
}

#[tokio::test]
async fn client_attaches_authorization_and_maps_provider_errors() {
    let server = MockServer::start();
    let mock = server.mock(|when, then| {
        when.method(POST)
            .path("/v1/get_voice")
            .header("authorization", "Bearer sk-test");
        then.status(200).json_body(json!({
            "base_resp": { "status_code": 1004, "status_msg": "auth failed" }
        }));
    });

    let err = list_voices(&client(&server), "all").await.unwrap_err();
    mock.assert();
    assert!(err.to_string().contains("1004"));
    assert!(err.to_string().contains("auth failed"));
}

#[tokio::test]
async fn t2a_create_and_query_use_expected_endpoints() {
    let server = MockServer::start();
    let create = server.mock(|when, then| {
        when.method(POST)
            .path("/v1/t2a_async_v2")
            .json_body_partial(r#"{ "model": "speech-2.8-hd" }"#);
        then.status(200).json_body(json!({
            "task_id": "task-1",
            "file_id": "file-1",
            "usage_characters": 2,
            "base_resp": { "status_code": 0, "status_msg": "ok" }
        }));
    });
    let query = server.mock(|when, then| {
        when.method(GET)
            .path("/v1/query/t2a_async_query_v2")
            .query_param("task_id", "task-1");
        then.status(200).json_body(json!({
            "task_id": "task-1",
            "status": "Success",
            "file_id": "file-2",
            "base_resp": { "status_code": 0, "status_msg": "ok" }
        }));
    });

    let payload = T2APayload {
        model: "speech-2.8-hd".to_string(),
        language_boost: None,
        text: Some("你好".to_string()),
        text_file_id: None,
        voice_setting: VoiceSetting {
            voice_id: "v1".to_string(),
            speed: None,
            vol: None,
            pitch: None,
            emotion: None,
        },
        audio_setting: None,
    };

    let created = create_t2a_task(&client(&server), &payload).await.unwrap();
    let status = query_t2a_task(&client(&server), "task-1").await.unwrap();

    create.assert();
    query.assert();
    assert_eq!(created.task_id, "task-1");
    assert_eq!(status.file_id.as_deref(), Some("file-2"));
}

#[tokio::test]
async fn file_download_writes_response_body() {
    let server = MockServer::start();
    let mock = server.mock(|when, then| {
        when.method(GET)
            .path("/v1/files/retrieve_content")
            .query_param("file_id", "file-1");
        then.status(200).body("audio bytes");
    });
    let dir = tempdir().unwrap();
    let output = dir.path().join("out.mp3");

    let result = download_file_content(&client(&server), "file-1", &output)
        .await
        .unwrap();

    mock.assert();
    assert_eq!(result.bytes, 11);
    assert_eq!(std::fs::read_to_string(output).unwrap(), "audio bytes");
}

#[tokio::test]
async fn voices_upload_and_clone_use_expected_endpoints() {
    let server = MockServer::start();
    let voices = server.mock(|when, then| {
        when.method(POST)
            .path("/v1/get_voice")
            .json_body(json!({ "voice_type": "all" }));
        then.status(200).json_body(json!({
            "voice_cloning": [{ "voice_id": "v1", "voice_name": "Mine" }]
        }));
    });
    let upload = server.mock(|when, then| {
        when.method(POST).path("/v1/files/upload");
        then.status(200).json_body(json!({
            "file": { "file_id": 42, "bytes": 3, "filename": "a.wav" }
        }));
    });
    let clone = server.mock(|when, then| {
        when.method(POST)
            .path("/v1/voice_clone")
            .json_body_partial(r#"{ "voice_id": "newvoice" }"#);
        then.status(200).json_body(json!({
            "voice_id": "newvoice",
            "demo_audio": "https://example.test/demo.mp3"
        }));
    });

    let dir = tempdir().unwrap();
    let sample = dir.path().join("a.wav");
    std::fs::write(&sample, "abc").unwrap();

    let list = list_voices(&client(&server), "all").await.unwrap();
    let uploaded = upload_file(&client(&server), &sample, "voice_clone")
        .await
        .unwrap();
    let cloned = clone_voice(
        &client(&server),
        CloneVoiceArgs {
            file_id: uploaded.file_id,
            voice_id: "newvoice".to_string(),
            model: None,
            preview_text: Some("试听".to_string()),
            noise_reduction: None,
            volume_normalization: None,
        },
    )
    .await
    .unwrap();

    voices.assert();
    upload.assert();
    clone.assert();
    assert_eq!(list.voice_cloning.unwrap()[0].voice_id, "v1");
    assert_eq!(
        cloned.demo_audio.as_deref(),
        Some("https://example.test/demo.mp3")
    );
}
