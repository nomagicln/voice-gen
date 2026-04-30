# voice-gen Rust CLI + Library Redesign

> Date: 2026-04-30
> Status: Approved by user direction

## Goal

Rewrite `voice-gen` in Rust, remove the TUI/REPL implementation, preserve the existing headless CLI capability, and expose the same business capabilities as a Rust library that a Tauri backend can call directly.

## Decisions

- The Rust crate is the primary product boundary.
- The CLI binary is a thin wrapper over the library.
- Tauri integration uses the Rust crate directly, not a sidecar process.
- The old Bun/TypeScript implementation is fully replaced, not kept as a parallel runtime.
- The current headless command surface remains the compatibility target.
- Progress is exposed from the library through callbacks so the CLI and Tauri can consume the same event stream.

## Non-Goals

- No TUI, REPL, slash commands, React, opentui, command scrollback, prompt history, or terminal UI state.
- No JavaScript or Bun runtime in the final implementation.
- No Tauri app is added to this repository.
- No new product features beyond preserving the headless CLI capabilities.

## User-Facing CLI

The Rust binary remains named `voice-gen`. It preserves the current headless command families:

| Command | Purpose |
|---|---|
| `voice-gen auth set --api-key <key> [--base-url <url>]` | Save MiniMax credentials |
| `voice-gen show [--json]` | Show session defaults |
| `voice-gen use <key> <value>` | Set session defaults |
| `voice-gen voices [--json]` | List available voices |
| `voice-gen synth <text> ...` | Synthesize a single clip |
| `voice-gen batch ...` | Synthesize JSON files from an input directory |
| `voice-gen record <out> ...` | Record microphone audio through ffmpeg |
| `voice-gen clone <sample> --voice <id> ...` | Upload and clone a voice sample |
| `voice-gen tasks ...` | List persisted synthesis task history |

The CLI keeps the current conventions:

- Success output goes to stdout.
- Human-readable output is the default.
- `--json` emits machine-readable JSON for supported commands.
- Errors go to stderr.
- Missing credentials exit with code `2`.
- Batch exits with code `1` when any item fails.
- Long-running commands print progress in human mode and suppress progress noise in JSON mode.

The Rust CLI may improve help text and validation, but it must not intentionally break existing command names or common flag names from the current headless CLI.

## Library API

The crate exposes high-level async APIs. Tauri should not need to assemble MiniMax endpoints or raw HTTP requests.

Primary API shape:

```rust
use voice_gen::{
    VoiceGen,
    VoiceGenConfig,
    SynthRequest,
    BatchRequest,
    CloneVoiceRequest,
    RecordRequest,
    VoiceGenEvent,
};

let client = VoiceGen::new(VoiceGenConfig::from_store().await?);

let result = client
    .synth_text(SynthRequest {
        text: "你好".to_string(),
        voice: Some("myvoice".to_string()),
        output: "output/hello.mp3".into(),
        ..Default::default()
    }, |event: VoiceGenEvent| {
        // Tauri can forward this through app_handle.emit(...)
    })
    .await?;
```

Public modules:

- `config`: load/save credentials and session defaults.
- `models`: request, response, task, batch, and event types.
- `client`: MiniMax HTTP client used internally and available for advanced callers only where needed.
- `services`: high-level operations for voices, synth, batch, clone, record, and tasks.
- `store`: filesystem persistence for config, session, tasks, and batches.
- `cli`: argument parsing and output formatting support for the binary.

The stable library entry point is `VoiceGen`. Lower-level modules are public only where they serve Tauri integration or tests; HTTP details remain behind high-level methods.

## Progress Events

Long-running library calls accept a callback:

```rust
pub async fn synth_text<F>(&self, request: SynthRequest, on_event: F) -> Result<SynthResult>
where
    F: FnMut(VoiceGenEvent) + Send;
```

Event variants:

- `RecordingStarted { output, duration_sec, device_index }`
- `RecordingProgress { elapsed_sec, duration_sec }`
- `RecordingFinished { output, bytes }`
- `UploadStarted { path }`
- `UploadFinished { file_id, bytes }`
- `CloneStarted { voice_id }`
- `CloneFinished { voice_id, demo_audio }`
- `SynthCreated { task_id, file_id, voice_id }`
- `SynthPolling { task_id, poll_count, status }`
- `SynthDownloaded { task_id, output, bytes }`
- `BatchStarted { id, total }`
- `BatchItemChanged { id, index, total, input, output, status, task_id }`
- `BatchFinished { id, ok, failed, skipped, total }`

The CLI maps these events to the current progress messages. A Tauri app can map the same events to frontend events without parsing terminal text.

## Persistence

The Rust implementation keeps the existing data contract:

```text
~/.config/voice-gen/
  config.json
  session.json
  tasks.jsonl
  batch/<batch-id>.json
```

`$XDG_CONFIG_HOME` takes precedence; otherwise use `~/.config/voice-gen`.

Config files use `serde` models and atomic writes for JSON files. `tasks.jsonl` remains append-only and tolerant of malformed lines when reading historical data.

Repository-local user material remains:

```text
samples/
input/
output/
```

The existing `.env` migration behavior is preserved: if `.env` contains `MINIMAX_API_KEY` and no saved config exists yet, credentials are copied into `config.json`; the `.env` file is not deleted.

## MiniMax Client

The internal HTTP client uses `reqwest` and `serde`.

Endpoints preserved from the current implementation:

- Create async T2A task: `POST /v1/t2a_async_v2`
- Query async T2A task: `GET /v1/query/t2a_async_query_v2`
- Voice listing and cloning endpoints matching the current TypeScript API behavior
- File upload and download endpoints matching the current TypeScript API behavior

API errors are represented by a structured `VoiceGenError` enum:

- `ConfigMissing`
- `InvalidInput`
- `Http`
- `MiniMax`
- `Io`
- `Json`
- `Timeout`
- `Ffmpeg`
- `TaskFailed`
- `BatchFailed`

Errors include user-readable messages for CLI output and structured fields where useful for Tauri.

## Synthesis

`SynthRequest` supports the current flags and payload behavior:

- `text`
- `text_file`
- `voice`
- `output`
- `speed`
- `pitch`
- `vol`
- `emotion`
- `format`
- `rate`
- `bitrate`
- `channels`
- `model`
- `language_boost`

Resolution order remains:

1. CLI/request fields
2. Stored session defaults
3. Built-in defaults such as `speech-2.8-hd`

The request validates that a voice and either text or text file content are available before contacting MiniMax.

## Batch

`BatchRequest` scans `input_dir` for `pattern`, defaulting to `*.json`, and writes outputs to `output_dir`.

Behavior preserved:

- Default concurrency is `1`.
- Existing output files are skipped unless `overwrite` is true.
- `continue_on_error` keeps processing after failed items.
- Batch state is saved to `~/.config/voice-gen/batch/<id>.json`.
- Fully successful batches delete their persisted state.
- Failed or partial batches leave state for inspection, matching the current persisted batch behavior.

Batch input files remain full MiniMax T2A JSON payloads. Global voice/model overrides apply over file contents.

## Record

Recording remains an ffmpeg-backed feature.

Behavior preserved:

- `voice-gen record --list-devices` lists audio devices.
- `voice-gen record <out> -d <sec> --device <index>` records to `samples/<out>` when the output path is relative.
- `VOICE_GEN_FFMPEG` overrides ffmpeg path.
- A sibling `ffmpeg` next to the executable is preferred before falling back to `$PATH`.

The Rust target keeps macOS `avfoundation` behavior because that is what the current implementation supports. Cross-platform recording is out of scope for this rewrite.

## Tauri Integration

A Tauri app should depend on the crate and call high-level async methods from commands:

```rust
#[tauri::command]
async fn synth(app: tauri::AppHandle, text: String, voice: String) -> Result<String, String> {
    let vg = voice_gen::VoiceGen::from_default_store()
        .await
        .map_err(|e| e.to_string())?;

    let result = vg
        .synth_text(
            voice_gen::SynthRequest {
                text,
                voice: Some(voice),
                output: "output/tauri.mp3".into(),
                ..Default::default()
            },
            |event| {
                let _ = app.emit("voice-gen://progress", event);
            },
        )
        .await
        .map_err(|e| e.to_string())?;

    Ok(result.output.display().to_string())
}
```

All public event and result types derive `Serialize` so they can be emitted directly from Tauri.

## Crate Structure

```text
Cargo.toml
src/
  lib.rs
  main.rs
  cli/
    mod.rs
    output.rs
  config/
    mod.rs
    paths.rs
    app_config.rs
    session.rs
  store/
    mod.rs
    atomic.rs
    tasks.rs
    batch.rs
  minimax/
    mod.rs
    client.rs
    files.rs
    t2a.rs
    voice.rs
  services/
    mod.rs
    voice_gen.rs
    synth.rs
    batch.rs
    record.rs
    clone.rs
    tasks.rs
  audio/
    mod.rs
    ffmpeg.rs
    devices.rs
  models/
    mod.rs
    events.rs
    errors.rs
    payload.rs
```

Tests live under:

```text
tests/
  config_store.rs
  session_store.rs
  task_store.rs
  batch_store.rs
  payload.rs
  cli.rs
  api_mock.rs
```

## Dependency Choices

- `tokio`: async runtime for CLI and library operations.
- `reqwest`: HTTP client with JSON and multipart support.
- `serde`, `serde_json`: persisted state and API payloads.
- `clap`: CLI parsing.
- `thiserror`: structured error type.
- `directories`: platform-aware config path fallback, while preserving XDG behavior.
- `tempfile`: tests.
- `wiremock` or `httpmock`: MiniMax API tests without network.
- `uuid` or time plus random suffix: batch IDs.

No TUI dependencies are included.

## Migration and Cleanup

Remove:

- `src/**/*.ts`
- `src/**/*.tsx`
- `tests/**/*.ts`
- `package.json`
- `bun.lock`
- `tsconfig.json`
- `vitest.config.ts`
- React/opentui/commander references
- Previous TUI design and implementation plan documents that no longer describe the active architecture

Update:

- `README.md` to describe Rust installation/build/test and CLI-only usage.
- `SKILL.md` to remove REPL/TUI instructions and describe CLI plus crate usage.
- `.gitignore` if needed for `target/`, `output/`, `samples/`, and generated binaries.

## Testing Strategy

Rust tests replace the Vitest suite.

Coverage targets:

- Config path resolution and `.env` migration
- Atomic JSON writes
- Session load/set/unset behavior
- Task event append/read/aggregate behavior
- Batch save/load/list/delete behavior
- Payload building and precedence
- CLI command and flag compatibility
- Mocked MiniMax create/query/download flow for `synth`
- Mocked batch success, skip, and failure behavior
- ffmpeg path resolution

Manual verification:

- `cargo test`
- `cargo run -- --help`
- `cargo run -- auth set --api-key test-key --base-url http://localhost:...`
- `cargo run -- show --json`
- `cargo run -- synth "你好" --voice test -o output/test.mp3` against a mock server
- `cargo run -- batch --input-dir input --output-dir output --voice test` against a mock server

## Acceptance Criteria

- `cargo test` passes.
- `cargo build --release` produces a `voice-gen` binary.
- Running `voice-gen` without a subcommand prints CLI help or an actionable message; it never launches a TUI.
- Existing headless command families are available.
- TUI and REPL source files are gone.
- There is no Bun/Node runtime requirement.
- The crate can be imported by another Rust crate and used from async code.
- Public progress events are serializable for Tauri emission.
