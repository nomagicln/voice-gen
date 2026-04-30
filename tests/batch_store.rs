use tempfile::tempdir;
use voice_gen::config::ConfigPaths;
use voice_gen::store::batch::{
    delete_batch, list_open_batches, load_batch, new_batch_id, save_batch, BatchItem, BatchState,
};

fn sample_batch() -> BatchState {
    BatchState {
        id: "b1".to_string(),
        started_at: "2026-04-30T00:00:00Z".to_string(),
        finished_at: None,
        input_dir: "/tmp/in".into(),
        output_dir: "/tmp/out".into(),
        voice: Some("myvoice".to_string()),
        model: None,
        concurrency: Some(1),
        overwrite: Some(false),
        continue_on_error: Some(false),
        items: vec![
            BatchItem {
                input: "a.json".into(),
                output: "a.mp3".into(),
                status: "pending".to_string(),
                ..Default::default()
            },
            BatchItem {
                input: "b.json".into(),
                output: "b.mp3".into(),
                status: "success".to_string(),
                ..Default::default()
            },
        ],
    }
}

#[tokio::test]
async fn batch_save_and_load_round_trip() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    save_batch(&paths, &sample_batch()).await.unwrap();
    let loaded = load_batch(&paths, "b1").await.unwrap().unwrap();

    assert_eq!(loaded.items.len(), 2);
    assert_eq!(loaded.voice.as_deref(), Some("myvoice"));
}

#[tokio::test]
async fn list_open_batches_returns_saved_ids() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    save_batch(&paths, &sample_batch()).await.unwrap();
    let ids = list_open_batches(&paths).await.unwrap();

    assert_eq!(ids, vec!["b1"]);
}

#[tokio::test]
async fn delete_batch_removes_file() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    save_batch(&paths, &sample_batch()).await.unwrap();
    delete_batch(&paths, "b1").await.unwrap();

    assert!(load_batch(&paths, "b1").await.unwrap().is_none());
}

#[test]
fn batch_id_has_sortable_shape() {
    let id = new_batch_id();
    assert_eq!(id.len(), "20260430-201010-12345678".len());
    assert_eq!(id.as_bytes()[8], b'-');
    assert_eq!(id.as_bytes()[15], b'-');
}
