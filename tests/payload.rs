use tempfile::tempdir;
use voice_gen::config::{AudioFormat, Session};
use voice_gen::models::payload::{build_t2a_payload, SynthRequest};

#[test]
fn payload_uses_session_defaults_and_request_fields() {
    let session = Session {
        voice: Some("myvoice".to_string()),
        model: Some("speech-2.8-hd".to_string()),
        speed: Some(1.1),
        format: Some(AudioFormat::Mp3),
        emotion: Some("calm".to_string()),
        language: Some("Chinese".to_string()),
    };

    let payload = build_t2a_payload(
        &SynthRequest {
            text: Some("你好".to_string()),
            ..Default::default()
        },
        &session,
    )
    .unwrap();

    assert_eq!(payload.voice_setting.voice_id, "myvoice");
    assert_eq!(payload.model, "speech-2.8-hd");
    assert_eq!(payload.voice_setting.speed, Some(1.1));
    assert_eq!(payload.voice_setting.emotion.as_deref(), Some("calm"));
    assert_eq!(
        payload.audio_setting.unwrap().format.as_deref(),
        Some("mp3")
    );
    assert_eq!(payload.language_boost.as_deref(), Some("Chinese"));
    assert_eq!(payload.text.as_deref(), Some("你好"));
}

#[test]
fn request_fields_override_session_defaults() {
    let session = Session {
        voice: Some("sessionvoice".to_string()),
        model: Some("speech-2.8-hd".to_string()),
        speed: Some(1.0),
        format: Some(AudioFormat::Mp3),
        ..Default::default()
    };

    let payload = build_t2a_payload(
        &SynthRequest {
            text: Some("x".to_string()),
            voice: Some("override".to_string()),
            model: Some("speech-2.8-turbo".to_string()),
            speed: Some(0.9),
            format: Some(AudioFormat::Flac),
            ..Default::default()
        },
        &session,
    )
    .unwrap();

    assert_eq!(payload.voice_setting.voice_id, "override");
    assert_eq!(payload.model, "speech-2.8-turbo");
    assert_eq!(payload.voice_setting.speed, Some(0.9));
    assert_eq!(
        payload.audio_setting.unwrap().format.as_deref(),
        Some("flac")
    );
}

#[test]
fn payload_requires_voice() {
    let err = build_t2a_payload(
        &SynthRequest {
            text: Some("x".to_string()),
            ..Default::default()
        },
        &Session::default(),
    )
    .unwrap_err();

    assert!(err.to_string().contains("voice"));
}

#[test]
fn payload_reads_text_file() {
    let dir = tempdir().unwrap();
    let file = dir.path().join("script.txt");
    std::fs::write(&file, "from file").unwrap();

    let payload = build_t2a_payload(
        &SynthRequest {
            voice: Some("v1".to_string()),
            text_file: Some(file),
            ..Default::default()
        },
        &Session::default(),
    )
    .unwrap();

    assert_eq!(payload.text.as_deref(), Some("from file"));
}

#[test]
fn payload_requires_text_or_file_id() {
    let err = build_t2a_payload(
        &SynthRequest {
            voice: Some("v1".to_string()),
            ..Default::default()
        },
        &Session::default(),
    )
    .unwrap_err();

    assert!(err.to_string().contains("text"));
}
