use tempfile::tempdir;
use voice_gen::config::{AudioFormat, ConfigPaths, Session, SessionKey};

#[tokio::test]
async fn session_returns_default_when_missing() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    let session = Session::load(&paths).await.unwrap();
    assert_eq!(session, Session::default());
}

#[tokio::test]
async fn session_set_and_unset_round_trip() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    Session::set_key(&paths, SessionKey::Voice, "myvoice")
        .await
        .unwrap();
    Session::set_key(&paths, SessionKey::Speed, "1.1")
        .await
        .unwrap();
    Session::set_key(&paths, SessionKey::Format, "mp3")
        .await
        .unwrap();

    let session = Session::load(&paths).await.unwrap();
    assert_eq!(session.voice.as_deref(), Some("myvoice"));
    assert_eq!(session.speed, Some(1.1));
    assert_eq!(session.format, Some(AudioFormat::Mp3));

    Session::unset_key(&paths, SessionKey::Voice).await.unwrap();
    let session = Session::load(&paths).await.unwrap();
    assert_eq!(session.voice, None);
}

#[test]
fn session_key_rejects_unknown_key() {
    assert!(SessionKey::parse("voice").is_ok());
    assert!(SessionKey::parse("language").is_ok());
    assert!(SessionKey::parse("unknown").is_err());
}
