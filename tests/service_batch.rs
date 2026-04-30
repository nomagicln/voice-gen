use httpmock::prelude::*;
use serde_json::json;
use tempfile::tempdir;
use voice_gen::config::ConfigPaths;
use voice_gen::models::{BatchRequest, VoiceGenEvent};
use voice_gen::services::{VoiceGen, VoiceGenConfig};

#[tokio::test]
async fn batch_synth_processes_json_files_and_skips_existing_outputs() {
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
        when.method(GET).path("/v1/query/t2a_async_query_v2");
        then.status(200).json_body(json!({
            "task_id": "task-1",
            "status": "Success",
            "file_id": "file-2",
            "base_resp": { "status_code": 0, "status_msg": "ok" }
        }));
    });
    server.mock(|when, then| {
        when.method(GET).path("/v1/files/retrieve_content");
        then.status(200).body("audio");
    });

    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));
    let input = dir.path().join("input");
    let output = dir.path().join("output");
    std::fs::create_dir_all(&input).unwrap();
    std::fs::create_dir_all(&output).unwrap();
    std::fs::write(
        input.join("01.json"),
        json!({
            "model": "speech-2.8-hd",
            "text": "one",
            "voice_setting": { "voice_id": "filevoice" }
        })
        .to_string(),
    )
    .unwrap();
    std::fs::write(
        input.join("02.json"),
        json!({
            "model": "speech-2.8-hd",
            "text": "two",
            "voice_setting": { "voice_id": "filevoice" }
        })
        .to_string(),
    )
    .unwrap();
    std::fs::write(output.join("02.mp3"), "existing").unwrap();

    let vg = VoiceGen::new(VoiceGenConfig {
        api_key: "sk-test".to_string(),
        base_url: server.base_url(),
        paths,
        poll_interval_ms: 1,
        timeout_ms: 1_000,
    });
    let mut events = Vec::new();

    let result = vg
        .batch_synth(
            BatchRequest {
                input_dir: input,
                output_dir: output.clone(),
                voice: Some("override".to_string()),
                model: None,
                concurrency: 1,
                overwrite: false,
                continue_on_error: false,
                pattern: "*.json".to_string(),
            },
            |event| events.push(event),
        )
        .await
        .unwrap();

    assert_eq!(result.ok, 1);
    assert_eq!(result.skipped, 1);
    assert_eq!(result.failed, 0);
    assert_eq!(
        std::fs::read_to_string(output.join("01.mp3")).unwrap(),
        "audio"
    );
    assert_eq!(
        std::fs::read_to_string(output.join("02.mp3")).unwrap(),
        "existing"
    );
    assert!(events.iter().any(|event| matches!(
        event,
        VoiceGenEvent::BatchFinished {
            ok: 1,
            skipped: 1,
            ..
        }
    )));
}
