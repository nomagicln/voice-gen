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
