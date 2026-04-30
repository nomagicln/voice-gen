# voice-gen

Rust CLI and library for MiniMax voice workflows:

1. record a microphone sample
2. clone a voice
3. synthesize audio with that voice

The project is CLI-only. There is no TUI or REPL runtime.

## Build

```bash
cargo build --release
./target/release/voice-gen --help
```

## CLI

```bash
voice-gen auth set --api-key sk-...
voice-gen use voice myvoice001
voice-gen voices
voice-gen synth "你好" --voice myvoice001 -o output/hello.mp3
voice-gen batch --input-dir input --output-dir output --voice myvoice001
voice-gen tasks --status downloaded
```

Use `--json` on supported commands for machine-readable output:

```bash
voice-gen show --json
voice-gen voices --json
voice-gen tasks --json
```

## Library Usage

Tauri backends can depend on this crate directly and call the high-level async API.

```rust
#[tauri::command]
async fn synth(app: tauri::AppHandle, text: String, voice: String) -> Result<String, String> {
    let vg = voice_gen::VoiceGen::from_default_store()
        .await
        .map_err(|e| e.to_string())?;

    let result = vg
        .synth_text(
            voice_gen::SynthRequest {
                text: Some(text),
                voice: Some(voice),
                output: Some("output/tauri.mp3".into()),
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

Progress events are serializable and can be emitted directly from Tauri.

## Data Locations

Persistent app data lives outside the repository:

- `~/.config/voice-gen/config.json`
- `~/.config/voice-gen/session.json`
- `~/.config/voice-gen/tasks.jsonl`
- `~/.config/voice-gen/batch/*.json`

Repository-local material:

- `samples/` for microphone recordings
- `input/` for batch JSON payloads
- `output/` for generated audio

If a legacy `.env` exists and no config has been saved yet, `MINIMAX_API_KEY` and `MINIMAX_BASE_URL` are copied into `config.json`.

## Recording

`voice-gen record` uses ffmpeg on macOS through `avfoundation`.

```bash
voice-gen record --list-devices
voice-gen record me.wav --device 0 -d 60
```

ffmpeg resolution order:

1. `VOICE_GEN_FFMPEG`
2. `ffmpeg` next to the `voice-gen` executable
3. `ffmpeg` from `$PATH`

## Development

```bash
cargo fmt
cargo test
cargo build --release
```
