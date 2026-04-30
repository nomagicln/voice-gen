pub mod output;

use std::path::PathBuf;

use clap::{CommandFactory, Parser, Subcommand};

use crate::audio::devices::list_devices;
use crate::config::{AppConfig, ConfigPaths, Session, SessionKey};
use crate::models::{
    BatchRequest, CloneVoiceRequest, RecordRequest, Result, SynthRequest, VoiceGenError,
    VoiceGenEvent,
};
use crate::services::VoiceGen;
use crate::store::tasks::{aggregate_tasks, read_task_events};

#[derive(Debug, Parser)]
#[command(
    name = "voice-gen",
    version,
    about = "CLI for MiniMax voice generation"
)]
pub struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Debug, Subcommand)]
enum Command {
    Auth {
        #[command(subcommand)]
        command: AuthCommand,
    },
    Show {
        #[arg(long)]
        json: bool,
    },
    Use {
        key: String,
        value: String,
    },
    Voices {
        #[arg(long)]
        json: bool,
    },
    Record {
        out: Option<PathBuf>,
        #[arg(short = 'd', long, default_value_t = 60.0)]
        duration: f64,
        #[arg(long, default_value_t = 0)]
        device: usize,
        #[arg(long)]
        list_devices: bool,
        #[arg(long)]
        json: bool,
    },
    Clone {
        sample: PathBuf,
        #[arg(long)]
        voice: String,
        #[arg(long)]
        preview: Option<String>,
        #[arg(long)]
        json: bool,
    },
    Synth {
        text: Option<String>,
        #[arg(long)]
        voice: Option<String>,
        #[arg(short = 'o', long)]
        output: Option<PathBuf>,
        #[arg(long)]
        speed: Option<f64>,
        #[arg(long)]
        pitch: Option<f64>,
        #[arg(long)]
        vol: Option<f64>,
        #[arg(long)]
        emotion: Option<String>,
        #[arg(long)]
        format: Option<crate::config::AudioFormat>,
        #[arg(long)]
        rate: Option<u32>,
        #[arg(long)]
        bitrate: Option<u32>,
        #[arg(long)]
        channels: Option<u32>,
        #[arg(long)]
        model: Option<String>,
        #[arg(long = "language-boost")]
        language_boost: Option<String>,
        #[arg(short = 'f', long = "text-file")]
        text_file: Option<PathBuf>,
        #[arg(long)]
        json: bool,
    },
    Batch {
        #[arg(short = 'd', long = "input-dir", default_value = "input")]
        input_dir: PathBuf,
        #[arg(short = 'O', long = "output-dir", default_value = "output")]
        output_dir: PathBuf,
        #[arg(long)]
        voice: Option<String>,
        #[arg(long, default_value_t = 1)]
        concurrency: usize,
        #[arg(long)]
        overwrite: bool,
        #[arg(long = "continue-on-error")]
        continue_on_error: bool,
        #[arg(long, default_value = "*.json")]
        pattern: String,
        #[arg(long)]
        json: bool,
    },
    Tasks {
        #[arg(long)]
        status: Option<String>,
        #[arg(long, default_value_t = 50)]
        limit: usize,
        #[arg(long)]
        json: bool,
    },
}

#[derive(Debug, Subcommand)]
enum AuthCommand {
    Set {
        #[arg(long = "api-key")]
        api_key: String,
        #[arg(long = "base-url")]
        base_url: Option<String>,
    },
}

pub async fn run() -> Result<i32> {
    let cli = Cli::parse();
    let Some(command) = cli.command else {
        let mut command = Cli::command();
        command.print_help().map_err(VoiceGenError::from)?;
        println!();
        return Ok(0);
    };

    match command {
        Command::Auth { command } => run_auth(command).await,
        Command::Show { json } => run_show(json).await,
        Command::Use { key, value } => run_use(&key, &value).await,
        Command::Voices { json } => run_voices(json).await,
        Command::Record {
            out,
            duration,
            device,
            list_devices: should_list_devices,
            json,
        } => run_record(out, duration, device, should_list_devices, json).await,
        Command::Clone {
            sample,
            voice,
            preview,
            json,
        } => run_clone(sample, voice, preview, json).await,
        Command::Synth {
            text,
            voice,
            output,
            speed,
            pitch,
            vol,
            emotion,
            format,
            rate,
            bitrate,
            channels,
            model,
            language_boost,
            text_file,
            json,
        } => {
            run_synth(
                SynthRequest {
                    text,
                    text_file,
                    text_file_id: None,
                    voice,
                    output,
                    speed,
                    pitch,
                    vol,
                    emotion,
                    format,
                    rate,
                    bitrate,
                    channels,
                    model,
                    language_boost,
                },
                json,
            )
            .await
        }
        Command::Batch {
            input_dir,
            output_dir,
            voice,
            concurrency,
            overwrite,
            continue_on_error,
            pattern,
            json,
        } => {
            run_batch(
                BatchRequest {
                    input_dir,
                    output_dir,
                    voice,
                    model: None,
                    concurrency,
                    overwrite,
                    continue_on_error,
                    pattern,
                },
                json,
            )
            .await
        }
        Command::Tasks {
            status,
            limit,
            json,
        } => run_tasks(status, limit, json).await,
    }
}

pub fn exit_code(error: &VoiceGenError) -> i32 {
    match error {
        VoiceGenError::ConfigMissing | VoiceGenError::InvalidInput(_) => 2,
        VoiceGenError::BatchFailed(_) => 1,
        _ => 1,
    }
}

async fn run_auth(command: AuthCommand) -> Result<i32> {
    match command {
        AuthCommand::Set { api_key, base_url } => {
            let paths = ConfigPaths::default();
            let current = AppConfig::load(&paths).await?;
            AppConfig {
                api_key: Some(api_key),
                base_url: base_url.or(current.base_url),
            }
            .save(&paths)
            .await?;
            println!("saved");
            Ok(0)
        }
    }
}

async fn run_show(json: bool) -> Result<i32> {
    let session = Session::load(&ConfigPaths::default()).await?;
    if json {
        println!("{}", serde_json::to_string_pretty(&session)?);
    } else {
        println!(
            "{}",
            output::kv(&[
                (
                    "voice",
                    session.voice.as_deref().unwrap_or("(未设置)").to_string()
                ),
                (
                    "model",
                    session.model.as_deref().unwrap_or("(未设置)").to_string()
                ),
                (
                    "speed",
                    session
                        .speed
                        .map(|v| v.to_string())
                        .unwrap_or_else(|| "(未设置)".to_string()),
                ),
                (
                    "format",
                    session
                        .format
                        .map(|v| v.to_string())
                        .unwrap_or_else(|| "(未设置)".to_string()),
                ),
                (
                    "emotion",
                    session.emotion.as_deref().unwrap_or("(未设置)").to_string(),
                ),
                (
                    "language",
                    session
                        .language
                        .as_deref()
                        .unwrap_or("(未设置)")
                        .to_string(),
                ),
            ])
        );
    }
    Ok(0)
}

async fn run_use(key: &str, value: &str) -> Result<i32> {
    let key = SessionKey::parse(key)?;
    Session::set_key(&ConfigPaths::default(), key, value).await?;
    println!("set {} = {}", key_name(key), value);
    Ok(0)
}

async fn run_voices(json: bool) -> Result<i32> {
    let vg = VoiceGen::from_default_store().await?;
    let voices = vg.voices().await?;
    if json {
        println!("{}", serde_json::to_string_pretty(&voices)?);
    } else {
        let mut rows = Vec::new();
        for (group, entries) in [
            ("system_voice", voices.system_voice.unwrap_or_default()),
            ("voice_cloning", voices.voice_cloning.unwrap_or_default()),
            (
                "voice_generation",
                voices.voice_generation.unwrap_or_default(),
            ),
        ] {
            for voice in entries {
                rows.push(vec![
                    voice.voice_id,
                    group.to_string(),
                    voice.created_time.unwrap_or_else(|| "-".to_string()),
                    voice.voice_name.unwrap_or_default(),
                ]);
            }
        }
        println!(
            "{}",
            output::table(&["id", "group", "created", "name"], &rows)
        );
    }
    Ok(0)
}

async fn run_record(
    out: Option<PathBuf>,
    duration: f64,
    device: usize,
    should_list_devices: bool,
    json: bool,
) -> Result<i32> {
    if should_list_devices {
        let devices = list_devices().await?;
        if json {
            println!("{}", serde_json::to_string_pretty(&devices)?);
        } else if devices.audio.is_empty() {
            println!("(no audio devices)");
        } else {
            for device in devices.audio {
                println!("[{}] {}", device.index, device.name);
            }
        }
        return Ok(0);
    }

    let out = out.ok_or_else(|| {
        VoiceGenError::InvalidInput(
            "用法: voice-gen record <out> [--device <i>] [-d <sec>]  |  voice-gen record --list-devices".to_string(),
        )
    })?;
    let output = if out.is_absolute() {
        out
    } else {
        PathBuf::from("samples").join(out)
    };
    let result = crate::audio::record::record(
        RecordRequest {
            output,
            duration_sec: duration,
            device_index: device,
            ..Default::default()
        },
        |event| print_event(event, json),
    )
    .await?;
    if json {
        println!("{}", serde_json::to_string_pretty(&result)?);
    } else {
        println!(
            "recorded {} ({} bytes)",
            result.path.display(),
            result.bytes
        );
    }
    Ok(0)
}

async fn run_clone(
    sample: PathBuf,
    voice: String,
    preview: Option<String>,
    json: bool,
) -> Result<i32> {
    let vg = VoiceGen::from_default_store().await?;
    let result = vg
        .clone_voice(
            CloneVoiceRequest {
                sample,
                voice: voice.clone(),
                preview,
                ..Default::default()
            },
            |event| print_event(event, json),
        )
        .await?;
    if json {
        println!("{}", serde_json::to_string_pretty(&result)?);
    } else {
        println!(
            "{}",
            output::kv(&[
                ("voice_id", voice),
                ("demo", result.demo_audio.unwrap_or_else(|| "-".to_string())),
            ])
        );
    }
    Ok(0)
}

async fn run_synth(request: SynthRequest, json: bool) -> Result<i32> {
    let vg = VoiceGen::from_default_store().await?;
    let result = vg
        .synth_text(request, |event| print_event(event, json))
        .await?;
    if json {
        println!("{}", serde_json::to_string_pretty(&result)?);
    } else {
        println!(
            "{}",
            output::kv(&[
                ("task_id", result.task_id),
                ("status", result.status),
                ("output", result.output.display().to_string()),
            ])
        );
    }
    Ok(0)
}

async fn run_batch(request: BatchRequest, json: bool) -> Result<i32> {
    let vg = VoiceGen::from_default_store().await?;
    let result = vg
        .batch_synth(request, |event| print_event(event, json))
        .await?;
    if json {
        println!("{}", serde_json::to_string_pretty(&result)?);
    } else {
        println!(
            "{}",
            output::kv(&[
                ("batch", result.id),
                ("ok", result.ok.to_string()),
                ("skipped", result.skipped.to_string()),
                ("failed", result.failed.to_string()),
                ("total", result.total.to_string()),
            ])
        );
    }
    Ok(if result.failed > 0 { 1 } else { 0 })
}

async fn run_tasks(status: Option<String>, limit: usize, json: bool) -> Result<i32> {
    let paths = ConfigPaths::default();
    let mut rows = aggregate_tasks(read_task_events(&paths).await?);
    if let Some(status) = status {
        rows.retain(|row| {
            row.status
                .as_deref()
                .map(|value| value.eq_ignore_ascii_case(&status))
                .unwrap_or(false)
        });
    }
    rows.truncate(limit);
    if json {
        println!("{}", serde_json::to_string_pretty(&rows)?);
    } else {
        let rows = rows
            .into_iter()
            .map(|row| {
                vec![
                    row.task_id,
                    row.status.unwrap_or_else(|| "?".to_string()),
                    row.voice_id.unwrap_or_else(|| "-".to_string()),
                    row.output.unwrap_or_else(|| "-".to_string()),
                ]
            })
            .collect::<Vec<_>>();
        println!(
            "{}",
            output::table(&["task_id", "status", "voice", "output"], &rows)
        );
    }
    Ok(0)
}

fn print_event(event: VoiceGenEvent, silent: bool) {
    if silent {
        return;
    }
    match event {
        VoiceGenEvent::RecordingStarted {
            output,
            duration_sec,
            device_index,
        } => eprintln!(
            "recording {}s -> {} (device {})",
            duration_sec,
            output.display(),
            device_index
        ),
        VoiceGenEvent::RecordingProgress {
            elapsed_sec,
            duration_sec,
        } => eprintln!("  recording {:.1}/{:.1}s", elapsed_sec, duration_sec),
        VoiceGenEvent::RecordingFinished { output, bytes } => {
            eprintln!("recorded {} ({} bytes)", output.display(), bytes)
        }
        VoiceGenEvent::UploadStarted { path } => eprintln!("uploading {}", path.display()),
        VoiceGenEvent::UploadFinished { file_id, bytes } => {
            eprintln!("uploaded file_id={} ({} bytes)", file_id, bytes)
        }
        VoiceGenEvent::CloneStarted { voice_id } => eprintln!("cloning voice_id={voice_id}"),
        VoiceGenEvent::CloneFinished { .. } => eprintln!("clone done"),
        VoiceGenEvent::SynthCreated { task_id, .. } => eprintln!("submitted task_id={task_id}"),
        VoiceGenEvent::SynthPolling {
            task_id,
            poll_count,
            ..
        } => eprintln!("  polling #{poll_count} task_id={task_id}"),
        VoiceGenEvent::SynthDownloaded { .. } => eprintln!("downloaded"),
        VoiceGenEvent::BatchStarted { id, total } => eprintln!("batch {id} total={total}"),
        VoiceGenEvent::BatchItemChanged {
            index,
            total,
            input,
            output,
            status,
            task_id,
            ..
        } => eprintln!(
            "[{}/{}] {} {} -> {} {}",
            index + 1,
            total,
            status,
            input.display(),
            output.display(),
            task_id.unwrap_or_default()
        ),
        VoiceGenEvent::BatchFinished {
            ok,
            failed,
            skipped,
            total,
            ..
        } => eprintln!("batch done ok={ok} skipped={skipped} failed={failed} total={total}"),
    }
}

fn key_name(key: SessionKey) -> &'static str {
    match key {
        SessionKey::Voice => "voice",
        SessionKey::Model => "model",
        SessionKey::Speed => "speed",
        SessionKey::Format => "format",
        SessionKey::Emotion => "emotion",
        SessionKey::Language => "language",
    }
}
