use tempfile::tempdir;
use voice_gen::config::ConfigPaths;
use voice_gen::store::tasks::{
    aggregate_tasks, append_task_event, list_unfinished_recent, read_task_events, TaskEvent,
};

#[tokio::test]
async fn task_events_append_and_read_round_trip() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));

    append_task_event(
        &paths,
        TaskEvent {
            event: "create".to_string(),
            task_id: Some("1".to_string()),
            status: Some("submitted".to_string()),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let events = read_task_events(&paths).await.unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].task_id.as_deref(), Some("1"));
    assert!(events[0].ts.is_some());
}

#[test]
fn aggregate_tasks_uses_latest_non_empty_values() {
    let events = vec![
        TaskEvent {
            ts: Some("2026-04-30T00:00:00Z".to_string()),
            event: "create".to_string(),
            task_id: Some("1".to_string()),
            status: Some("submitted".to_string()),
            voice_id: Some("v1".to_string()),
            ..Default::default()
        },
        TaskEvent {
            ts: Some("2026-04-30T00:01:00Z".to_string()),
            event: "wait".to_string(),
            task_id: Some("1".to_string()),
            status: Some("success".to_string()),
            ..Default::default()
        },
    ];

    let rows = aggregate_tasks(events);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].status.as_deref(), Some("success"));
    assert_eq!(rows[0].voice_id.as_deref(), Some("v1"));
    assert_eq!(rows[0].history.len(), 2);
}

#[tokio::test]
async fn list_unfinished_recent_filters_by_status_and_age() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));
    let recent = chrono::Utc::now() - chrono::Duration::minutes(1);
    let stale = chrono::Utc::now() - chrono::Duration::hours(10);

    append_task_event(
        &paths,
        TaskEvent {
            ts: Some(recent.to_rfc3339()),
            event: "create".to_string(),
            task_id: Some("recent".to_string()),
            status: Some("processing".to_string()),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    append_task_event(
        &paths,
        TaskEvent {
            ts: Some(stale.to_rfc3339()),
            event: "create".to_string(),
            task_id: Some("stale".to_string()),
            status: Some("processing".to_string()),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let rows = list_unfinished_recent(&paths).await.unwrap();
    assert_eq!(
        rows.iter()
            .map(|row| row.task_id.as_str())
            .collect::<Vec<_>>(),
        ["recent"]
    );
}

#[tokio::test]
async fn read_task_events_skips_malformed_lines() {
    let dir = tempdir().unwrap();
    let paths = ConfigPaths::from_root(dir.path().join("voice-gen"));
    tokio::fs::create_dir_all(paths.tasks.parent().unwrap())
        .await
        .unwrap();
    tokio::fs::write(
        &paths.tasks,
        "{\"event\":\"create\",\"task_id\":\"ok\"}\nnot json\n",
    )
    .await
    .unwrap();

    let events = read_task_events(&paths).await.unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].task_id.as_deref(), Some("ok"));
}
