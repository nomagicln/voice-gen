use std::fs;

use tempfile::tempdir;
use voice_gen::config::{config_dir_from_values, migrate_dotenv, AppConfig, ConfigPaths};

#[test]
fn config_dir_uses_xdg_config_home() {
    let path = config_dir_from_values(Some("/tmp/xdg"), Some("/Users/example"));
    assert_eq!(path, std::path::PathBuf::from("/tmp/xdg/voice-gen"));
}

#[test]
fn config_dir_falls_back_to_home_config() {
    let path = config_dir_from_values(None, Some("/Users/example"));
    assert_eq!(
        path,
        std::path::PathBuf::from("/Users/example/.config/voice-gen")
    );
}

#[tokio::test]
async fn config_save_and_load_round_trip() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    AppConfig {
        api_key: Some("sk-test".to_string()),
        base_url: Some("https://example.test".to_string()),
    }
    .save(&paths)
    .await
    .unwrap();

    let loaded = AppConfig::load(&paths).await.unwrap();
    assert_eq!(loaded.api_key.as_deref(), Some("sk-test"));
    assert_eq!(loaded.base_url.as_deref(), Some("https://example.test"));
}

#[tokio::test]
async fn migrate_dotenv_copies_credentials_when_config_absent() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));
    let repo = dir.path().join("repo");
    fs::create_dir_all(&repo).unwrap();
    fs::write(
        repo.join(".env"),
        "MINIMAX_API_KEY=sk-env\nMINIMAX_BASE_URL=https://mini.test\n",
    )
    .unwrap();

    let result = migrate_dotenv(&paths, &repo).await.unwrap();
    assert!(result.migrated);

    let loaded = AppConfig::load(&paths).await.unwrap();
    assert_eq!(loaded.api_key.as_deref(), Some("sk-env"));
    assert_eq!(loaded.base_url.as_deref(), Some("https://mini.test"));
}

#[tokio::test]
async fn migrate_dotenv_does_not_overwrite_existing_config() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));
    let repo = dir.path().join("repo");
    fs::create_dir_all(&repo).unwrap();
    fs::write(repo.join(".env"), "MINIMAX_API_KEY=sk-env\n").unwrap();

    AppConfig {
        api_key: Some("sk-existing".to_string()),
        base_url: None,
    }
    .save(&paths)
    .await
    .unwrap();

    let result = migrate_dotenv(&paths, &repo).await.unwrap();
    assert!(!result.migrated);
    assert_eq!(result.reason.as_deref(), Some("config exists"));

    let loaded = AppConfig::load(&paths).await.unwrap();
    assert_eq!(loaded.api_key.as_deref(), Some("sk-existing"));
}
