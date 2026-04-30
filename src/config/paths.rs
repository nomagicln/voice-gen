use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigPaths {
    pub root: PathBuf,
    pub config: PathBuf,
    pub session: PathBuf,
    pub tasks: PathBuf,
    pub batch_dir: PathBuf,
    pub history: PathBuf,
}

impl ConfigPaths {
    pub fn from_root(root: impl Into<PathBuf>) -> Self {
        let root = root.into();
        Self {
            config: root.join("config.json"),
            session: root.join("session.json"),
            tasks: root.join("tasks.jsonl"),
            batch_dir: root.join("batch"),
            history: root.join("history"),
            root,
        }
    }

    pub fn default() -> Self {
        Self::from_root(config_dir())
    }
}

pub fn config_dir() -> PathBuf {
    let xdg = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from);
    let home = std::env::var_os("HOME").map(PathBuf::from);
    match (xdg, home) {
        (Some(xdg), _) if !xdg.as_os_str().is_empty() => xdg.join("voice-gen"),
        (_, Some(home)) => home.join(".config").join("voice-gen"),
        _ => directories::BaseDirs::new()
            .map(|dirs| dirs.config_dir().join("voice-gen"))
            .unwrap_or_else(|| PathBuf::from(".voice-gen")),
    }
}

pub fn config_dir_from_values(xdg: Option<&str>, home: Option<&str>) -> PathBuf {
    match (xdg, home) {
        (Some(xdg), _) if !xdg.is_empty() => PathBuf::from(xdg).join("voice-gen"),
        (_, Some(home)) => PathBuf::from(home).join(".config").join("voice-gen"),
        _ => PathBuf::from(".voice-gen"),
    }
}
