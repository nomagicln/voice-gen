---
name: using-voice-gen
description: Use when generating TTS audio in this voice-gen repo, calling the Rust CLI, or integrating the `voice_gen` Rust crate from a Tauri backend.
---

# Using voice-gen

`voice-gen` is a Rust CLI plus library for MiniMax voice generation. It is CLI-only; there is no TUI or REPL.

## Setup

```bash
cargo build --release
./target/release/voice-gen auth set --api-key sk-...
```

Credentials are stored at `~/.config/voice-gen/config.json`.

## Common CLI Commands

```bash
voice-gen use voice myvoice001
voice-gen voices
voice-gen synth "你好" --voice myvoice001 -o output/hello.mp3
voice-gen batch --input-dir input --output-dir output --voice myvoice001
voice-gen tasks --status downloaded
```

Use `--json` for machine-readable output where supported:

```bash
voice-gen show --json
voice-gen voices --json
voice-gen tasks --json
```

## Batch Contract

Batch input files live in `input/` and are full MiniMax T2A JSON payloads. The output basename follows the input basename:

```text
input/01_intro.json -> output/01_intro.mp3
input/02_body.json  -> output/02_body.mp3
```

Existing output files are skipped unless `--overwrite` is passed.

## Tauri Integration

Depend on the Rust crate and call `VoiceGen` from Tauri commands. Forward progress by mapping `VoiceGenEvent` to `app.emit(...)`.

```rust
let vg = voice_gen::VoiceGen::from_default_store().await?;
let result = vg
    .synth_text(request, |event| {
        let _ = app.emit("voice-gen://progress", event);
    })
    .await?;
```

Public request, result, and event types are serializable.

## Paths

- `samples/`: local microphone recordings
- `input/`: batch JSON payloads
- `output/`: generated audio
- `~/.config/voice-gen/config.json`: API key and base URL
- `~/.config/voice-gen/session.json`: defaults set by `voice-gen use`
- `~/.config/voice-gen/tasks.jsonl`: task history
- `~/.config/voice-gen/batch/*.json`: unfinished batch state

## Recording

Recording uses ffmpeg on macOS through `avfoundation`.

```bash
voice-gen record --list-devices
voice-gen record me.wav --device 0 -d 60
```

Set `VOICE_GEN_FFMPEG=/path/to/ffmpeg` to override ffmpeg discovery.
