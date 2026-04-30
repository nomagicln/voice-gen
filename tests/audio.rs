use tempfile::tempdir;
use voice_gen::audio::devices::parse_device_list;
use voice_gen::audio::ffmpeg::resolve_ffmpeg_with;

#[test]
fn resolve_ffmpeg_prefers_explicit_override() {
    let resolved = resolve_ffmpeg_with(Some("/custom/ffmpeg"), "/tmp/bin/voice-gen".as_ref());
    assert_eq!(resolved, std::path::PathBuf::from("/custom/ffmpeg"));
}

#[test]
fn resolve_ffmpeg_prefers_sibling_binary() {
    let dir = tempdir().unwrap();
    let ffmpeg = dir.path().join(if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    });
    std::fs::write(&ffmpeg, "").unwrap();
    let exe = dir.path().join("voice-gen");

    let resolved = resolve_ffmpeg_with(None, &exe);
    assert_eq!(resolved, ffmpeg);
}

#[test]
fn resolve_ffmpeg_falls_back_to_path_name() {
    let dir = tempdir().unwrap();
    let exe = dir.path().join("voice-gen");

    let resolved = resolve_ffmpeg_with(None, &exe);
    assert_eq!(
        resolved,
        std::path::PathBuf::from(if cfg!(windows) {
            "ffmpeg.exe"
        } else {
            "ffmpeg"
        })
    );
}

#[test]
fn parse_device_list_reads_avfoundation_sections() {
    let sample = r#"
[AVFoundation indev @ 0x7] AVFoundation video devices:
[AVFoundation indev @ 0x7] [0] FaceTime HD Camera
[AVFoundation indev @ 0x7] AVFoundation audio devices:
[AVFoundation indev @ 0x7] [0] MacBook Pro Microphone
[AVFoundation indev @ 0x7] [1] External USB Mic
"#;

    let devices = parse_device_list(sample);
    assert_eq!(devices.video[0].name, "FaceTime HD Camera");
    assert_eq!(
        devices
            .audio
            .iter()
            .map(|d| d.name.as_str())
            .collect::<Vec<_>>(),
        ["MacBook Pro Microphone", "External USB Mic"]
    );
}
