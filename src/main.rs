use clap::{CommandFactory, Parser, Subcommand};

#[derive(Debug, Parser)]
#[command(name = "voice-gen", version, about = "CLI for MiniMax voice generation")]
struct Cli {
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
        out: Option<String>,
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
        sample: String,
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
        output: Option<String>,
        #[arg(short = 'f', long = "text-file")]
        text_file: Option<String>,
        #[arg(long)]
        json: bool,
    },
    Batch {
        #[arg(short = 'd', long = "input-dir", default_value = "input")]
        input_dir: String,
        #[arg(short = 'O', long = "output-dir", default_value = "output")]
        output_dir: String,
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

fn main() {
    let cli = Cli::parse();
    if cli.command.is_none() {
        let mut command = Cli::command();
        command.print_help().expect("print help");
        println!();
    }
}
