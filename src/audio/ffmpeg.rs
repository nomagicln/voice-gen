use std::path::{Path, PathBuf};

pub fn resolve_ffmpeg() -> PathBuf {
    let override_path = std::env::var("VOICE_GEN_FFMPEG").ok();
    let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("voice-gen"));
    resolve_ffmpeg_with(override_path.as_deref(), &exe)
}

pub fn resolve_ffmpeg_with(override_path: Option<&str>, current_exe: &Path) -> PathBuf {
    if let Some(path) = override_path.filter(|value| !value.trim().is_empty()) {
        return PathBuf::from(path.trim());
    }

    if let Some(dir) = current_exe.parent() {
        let sibling = dir.join(exe_name("ffmpeg"));
        if sibling.exists() {
            return sibling;
        }
    }

    PathBuf::from(exe_name("ffmpeg"))
}

fn exe_name(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}
