use httpmock::prelude::*;
use serde_json::json;
use tempfile::tempdir;
use voice_gen::config::ConfigPaths;
use voice_gen::models::{SynthRequest, VoiceGenEvent};
use voice_gen::services::{VoiceGen, VoiceGenConfig};
use voice_gen::store::tasks::{aggregate_tasks, read_task_events};

#[tokio::test]
async fn synth_text_creates_polls_downloads_emits_events_and_logs_tasks() {
    let server = MockServer::start();
    server.mock(|when, then| {
        when.method(POST).path("/v1/t2a_async_v2");
        then.status(200).json_body(json!({
            "task_id": "task-1",
            "file_id": "file-1",
            "usage_characters": 2,
            "base_resp": { "status_code": 0, "status_msg": "ok" }
        }));
    });
    server.mock(|when, then| {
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
    server.mock(|when, then| {
        when.method(GET)
            .path("/v1/files/retrieve_content")
            .query_param("file_id", "file-2");
        then.status(200).body("audio");
    });

    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));
    let output = dir.path().join("output/hello.mp3");
    let vg = VoiceGen::new(VoiceGenConfig {
        api_key: "sk-test".to_string(),
        base_url: server.base_url(),
        paths: paths.clone(),
        poll_interval_ms: 1,
        timeout_ms: 1_000,
    });
    let mut events = Vec::new();

    let result = vg
        .synth_text(
            SynthRequest {
                text: Some("你好".to_string()),
                voice: Some("v1".to_string()),
                output: Some(output.clone()),
                ..Default::default()
            },
            |event| events.push(event),
        )
        .await
        .unwrap();

    assert_eq!(result.task_id, "task-1");
    assert_eq!(result.output, output);
    assert_eq!(std::fs::read_to_string(&result.output).unwrap(), "audio");
    assert!(events.iter().any(
        |event| matches!(event, VoiceGenEvent::SynthCreated { task_id, .. } if task_id == "task-1")
    ));
    assert!(events
        .iter()
        .any(|event| matches!(event, VoiceGenEvent::SynthDownloaded { bytes: 5, .. })));

    let rows = aggregate_tasks(read_task_events(&paths).await.unwrap());
    assert_eq!(rows[0].task_id, "task-1");
    assert_eq!(rows[0].status.as_deref(), Some("downloaded"));
}
