# Rust CLI + Library Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Bun/TypeScript TUI-capable app with a Rust crate plus a CLI-only `voice-gen` binary that preserves current headless capabilities and can be called directly from Tauri.

**Architecture:** `src/lib.rs` exposes the stable `VoiceGen` API and serializable request/result/event models. `src/main.rs` is a thin `clap` wrapper that calls the library and formats human or JSON output. Storage, MiniMax HTTP, audio recording, task history, and batch orchestration live in focused Rust modules with tests.

**Tech Stack:** Rust 2021, `tokio`, `reqwest`, `serde`, `clap`, `thiserror`, `directories`, `tempfile`, `httpmock`.

---

## File Structure

- Create `Cargo.toml`: crate metadata, library/binary targets, dependencies.
- Create `src/lib.rs`: public API exports.
- Create `src/main.rs`: CLI entrypoint.
- Create `src/models/*`: errors, API payloads, requests/results, progress events.
- Create `src/config/*`: config path, app config, session defaults.
- Create `src/store/*`: atomic writes, tasks JSONL, batch JSON.
- Create `src/minimax/*`: HTTP client, t2a, file, voice endpoints.
- Create `src/services/*`: high-level `VoiceGen`, synth, batch, clone, record, task listing.
- Create `src/audio/*`: ffmpeg resolution, device parsing/listing, recording.
- Create `src/cli/*`: clap command tree and output formatting.
- Create `tests/*`: Rust integration tests replacing Vitest coverage.
- Modify `README.md`: Rust CLI-only usage and crate usage.
- Modify `SKILL.md`: remove TUI/REPL instructions.
- Modify `.gitignore`: ensure `target/`, `output/`, and generated binaries are ignored.
- Delete TypeScript/Bun files after Rust replacements are green: `package.json`, `bun.lock`, `tsconfig.json`, `vitest.config.ts`, old `src/**/*.ts`, old `src/**/*.tsx`, old TS tests, old TUI docs.

## Task 1: Scaffold Rust Crate

**Files:**
- Create: `Cargo.toml`
- Create: `src/lib.rs`
- Create: `src/main.rs`
- Test: `tests/cli.rs`

- [ ] **Step 1: Write failing CLI smoke test**

```rust
use std::process::Command;

#[test]
fn binary_prints_help_without_tui() {
    let output = Command::new(env!("CARGO_BIN_EXE_voice-gen"))
        .arg("--help")
        .output()
        .expect("run voice-gen --help");

    assert!(output.status.success());
    let stdout = String::from_utf8_lossy(&output.stdout);
    assert!(stdout.contains("Usage:"));
    assert!(stdout.contains("synth"));
    assert!(!stdout.to_lowercase().contains("tui"));
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cargo test --test cli binary_prints_help_without_tui`

Expected: fails because `Cargo.toml` and the binary do not exist yet.

- [ ] **Step 3: Create minimal crate and CLI**

`Cargo.toml` defines package `voice-gen`, library crate `voice_gen`, and binary `voice-gen`. `src/main.rs` uses `clap` to expose the command names. `src/lib.rs` exports `VERSION` from `env!("CARGO_PKG_VERSION")`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cargo test --test cli binary_prints_help_without_tui`

Expected: pass.

## Task 2: Port Config and Session Store

**Files:**
- Create: `src/config/paths.rs`
- Create: `src/config/app_config.rs`
- Create: `src/config/session.rs`
- Create: `src/config/mod.rs`
- Create: `src/store/atomic.rs`
- Create: `src/store/mod.rs`
- Test: `tests/config_store.rs`
- Test: `tests/session_store.rs`

- [ ] **Step 1: Write failing config path and migration tests**

Test XDG path precedence, fallback to `~/.config/voice-gen`, save/load roundtrip, and `.env` migration into `config.json` when no config exists.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test --test config_store`

Expected: unresolved modules.

- [ ] **Step 3: Implement atomic write and config store**

Use `serde` structs:

```rust
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct AppConfig {
    pub api_key: Option<String>,
    pub base_url: Option<String>,
}
```

Preserve `.env` keys `MINIMAX_API_KEY` and `MINIMAX_BASE_URL`.

- [ ] **Step 4: Add session store tests**

Cover `voice`, `model`, `speed`, `format`, `emotion`, `language`, set, load, and unset.

- [ ] **Step 5: Implement session store**

Use:

```rust
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq)]
pub struct Session {
    pub voice: Option<String>,
    pub model: Option<String>,
    pub speed: Option<f64>,
    pub format: Option<AudioFormat>,
    pub emotion: Option<String>,
    pub language: Option<String>,
}
```

- [ ] **Step 6: Run tests**

Run: `cargo test --test config_store --test session_store`

Expected: pass.

## Task 3: Port Task and Batch Persistence

**Files:**
- Create: `src/store/tasks.rs`
- Create: `src/store/batch.rs`
- Modify: `src/store/mod.rs`
- Test: `tests/task_store.rs`
- Test: `tests/batch_store.rs`

- [ ] **Step 1: Write failing task JSONL tests**

Cover append/read, malformed-line tolerance, latest non-empty aggregate wins, and unfinished recent filtering within 9 hours.

- [ ] **Step 2: Implement task store**

Use `TaskEvent`, `TaskStatus`, and `AggregatedTask` with `serde` derives. Keep `tasks.jsonl` append-only.

- [ ] **Step 3: Write failing batch store tests**

Cover save/load, list open batches, delete batch, and generated batch id shape.

- [ ] **Step 4: Implement batch store**

Use `BatchState` and `BatchItem` structs compatible with current JSON field names such as `started_at`, `inputDir`, `outputDir`, `continueOnError`, `startedAt`, and `finishedAt`.

- [ ] **Step 5: Run tests**

Run: `cargo test --test task_store --test batch_store`

Expected: pass.

## Task 4: Define Models, Errors, and Payload Builder

**Files:**
- Create: `src/models/errors.rs`
- Create: `src/models/events.rs`
- Create: `src/models/payload.rs`
- Create: `src/models/mod.rs`
- Test: `tests/payload.rs`

- [ ] **Step 1: Write failing payload precedence tests**

Cover request fields overriding session, session defaults filling missing fields, built-in model default, missing voice error, and text-file loading.

- [ ] **Step 2: Implement `VoiceGenError`**

Use `thiserror` and include variants for config, input, HTTP, MiniMax, IO, JSON, timeout, ffmpeg, task failure, and batch failure.

- [ ] **Step 3: Implement request/result/event models**

All Tauri-facing request, result, and event types derive `Debug`, `Clone`, `Serialize`, and `Deserialize`.

- [ ] **Step 4: Implement `build_t2a_payload`**

Preserve current CLI fields and resolution order: request, session, default.

- [ ] **Step 5: Run tests**

Run: `cargo test --test payload`

Expected: pass.

## Task 5: Port MiniMax HTTP Client

**Files:**
- Create: `src/minimax/client.rs`
- Create: `src/minimax/t2a.rs`
- Create: `src/minimax/files.rs`
- Create: `src/minimax/voice.rs`
- Create: `src/minimax/mod.rs`
- Test: `tests/api_mock.rs`

- [ ] **Step 1: Write failing mock API tests**

Use `httpmock` to cover authorization header, provider `base_resp` error mapping, T2A create/query, file download, voices list, upload, and clone request bodies.

- [ ] **Step 2: Implement `MiniMaxClient`**

Wrap `reqwest::Client`, base URL, API key, JSON request handling, multipart upload, raw download, and structured error conversion.

- [ ] **Step 3: Implement endpoint helpers**

Mirror current TypeScript endpoint behavior for T2A, files, and voices.

- [ ] **Step 4: Run tests**

Run: `cargo test --test api_mock`

Expected: pass without network access.

## Task 6: Implement High-Level Services

**Files:**
- Create: `src/services/voice_gen.rs`
- Create: `src/services/synth.rs`
- Create: `src/services/batch.rs`
- Create: `src/services/clone.rs`
- Create: `src/services/tasks.rs`
- Create: `src/services/mod.rs`
- Modify: `src/lib.rs`
- Test: `tests/service_synth.rs`
- Test: `tests/service_batch.rs`

- [ ] **Step 1: Write failing `VoiceGen` API tests**

Use a mock MiniMax server and temp config directory to test `synth_text` creates, polls, downloads, emits events, and appends task events.

- [ ] **Step 2: Implement `VoiceGen::from_default_store` and `VoiceGen::new`**

Load config, validate API key for network operations, and create shared service dependencies.

- [ ] **Step 3: Implement synth service**

Use payload builder, create/query loop, timeout, download, task events, and progress callback.

- [ ] **Step 4: Write failing batch tests**

Cover successful batch, skipped output, failure with fail-fast, and `continue_on_error`.

- [ ] **Step 5: Implement batch service**

Scan files, apply voice/model overrides, persist batch state, emit per-item events, delete successful batch state.

- [ ] **Step 6: Implement voices, clone, and task listing services**

Use MiniMax endpoint helpers and store aggregation.

- [ ] **Step 7: Run tests**

Run: `cargo test --test service_synth --test service_batch`

Expected: pass.

## Task 7: Implement ffmpeg Audio Support

**Files:**
- Create: `src/audio/ffmpeg.rs`
- Create: `src/audio/devices.rs`
- Create: `src/audio/record.rs`
- Create: `src/audio/mod.rs`
- Create: `tests/audio.rs`

- [ ] **Step 1: Write failing ffmpeg resolution tests**

Cover `VOICE_GEN_FFMPEG`, sibling executable, and PATH fallback behavior.

- [ ] **Step 2: Implement ffmpeg resolution**

Preserve current executable lookup order.

- [ ] **Step 3: Write device parser test**

Use captured ffmpeg `avfoundation` device output and assert audio device indexes/names.

- [ ] **Step 4: Implement device listing and record command wrapper**

Use `tokio::process::Command`, create output directories, stream progress based on elapsed time, and preserve current macOS error hints.

- [ ] **Step 5: Run tests**

Run: `cargo test --test audio`

Expected: pass.

## Task 8: Implement CLI Thin Wrapper

**Files:**
- Create: `src/cli/mod.rs`
- Create: `src/cli/output.rs`
- Modify: `src/main.rs`
- Test: `tests/cli.rs`

- [ ] **Step 1: Expand failing CLI tests**

Assert command names and key flags exist for `voices`, `record`, `clone`, `synth`, `batch`, `tasks`, `use`, `show`, and `auth set`.

- [ ] **Step 2: Implement clap command tree**

Use `Parser`, `Subcommand`, and nested `AuthCommand`. Running with no subcommand prints help and exits successfully.

- [ ] **Step 3: Implement output helpers**

Port `table` and `kv` behavior to Rust and support JSON mode.

- [ ] **Step 4: Wire commands to `VoiceGen`**

Each command constructs request structs, passes a progress callback, and returns process exit codes matching current behavior.

- [ ] **Step 5: Run CLI tests**

Run: `cargo test --test cli`

Expected: pass.

## Task 9: Delete TypeScript/TUI Runtime and Update Docs

**Files:**
- Delete: `package.json`
- Delete: `bun.lock`
- Delete: `tsconfig.json`
- Delete: `vitest.config.ts`
- Delete: old TypeScript `src/**/*.ts` and `src/**/*.tsx` files replaced by Rust files
- Delete: old TypeScript tests under `tests/`
- Delete: old TUI-specific docs under `docs/superpowers/specs/2026-04-27-voice-gen-tui-design.md`
- Delete: old TUI-specific docs under `docs/superpowers/plans/2026-04-27-voice-gen-tui-implementation.md`
- Modify: `README.md`
- Modify: `SKILL.md`
- Modify: `.gitignore`

- [ ] **Step 1: Run full Rust test suite before cleanup**

Run: `cargo test`

Expected: pass.

- [ ] **Step 2: Remove old runtime files**

Remove Bun/TypeScript/TUI files once Rust tests cover the replacement behavior.

- [ ] **Step 3: Update README**

Document `cargo build --release`, CLI-only usage, config paths, ffmpeg behavior, and Tauri crate usage.

- [ ] **Step 4: Update skill**

Remove REPL/TUI instructions and keep CLI/script guidance.

- [ ] **Step 5: Run full verification**

Run:

```bash
cargo fmt --check
cargo test
cargo build --release
./target/release/voice-gen --help
```

Expected: all pass; help lists headless commands only.

## Self-Review

- Spec coverage: the plan covers Rust crate API, CLI-only behavior, Tauri progress callbacks, persistence, MiniMax client, ffmpeg recording, old runtime removal, README, and skill updates.
- Placeholder scan: no incomplete sections or undefined implementation markers are intentionally left in this plan.
- Type consistency: the plan consistently uses `VoiceGen`, `VoiceGenError`, `VoiceGenEvent`, `SynthRequest`, `BatchRequest`, and serde-based models across tasks.
