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

#[test]
fn help_lists_headless_commands() {
    let stdout = run_help(&["--help"]);
    for command in [
        "auth", "show", "use", "voices", "record", "clone", "synth", "batch", "tasks",
    ] {
        assert!(stdout.contains(command), "help missing {command}");
    }
}

#[test]
fn synth_help_exposes_current_flags() {
    let stdout = run_help(&["synth", "--help"]);
    for flag in [
        "--voice",
        "--output",
        "--speed",
        "--pitch",
        "--vol",
        "--emotion",
        "--format",
        "--rate",
        "--bitrate",
        "--channels",
        "--model",
        "--language-boost",
        "--text-file",
        "--json",
    ] {
        assert!(stdout.contains(flag), "synth help missing {flag}");
    }
}

#[test]
fn batch_and_auth_help_expose_current_flags() {
    let batch = run_help(&["batch", "--help"]);
    for flag in [
        "--input-dir",
        "--output-dir",
        "--voice",
        "--concurrency",
        "--overwrite",
        "--continue-on-error",
        "--pattern",
        "--json",
    ] {
        assert!(batch.contains(flag), "batch help missing {flag}");
    }

    let auth = run_help(&["auth", "set", "--help"]);
    assert!(auth.contains("--api-key"));
    assert!(auth.contains("--base-url"));
}

fn run_help(args: &[&str]) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_voice-gen"))
        .args(args)
        .output()
        .expect("run voice-gen help");
    assert!(output.status.success());
    String::from_utf8_lossy(&output.stdout).into_owned()
}
