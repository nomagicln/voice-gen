use std::path::Path;

use crate::models::{Result, VoiceGenError};

pub async fn atomic_write(path: &Path, contents: impl AsRef<[u8]>) -> Result<()> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| VoiceGenError::io(Some(parent.to_path_buf()), e))?;
    }

    let tmp = path.with_extension(format!(
        "{}tmp",
        path.extension()
            .and_then(|s| s.to_str())
            .map(|s| format!("{s}."))
            .unwrap_or_default()
    ));

    tokio::fs::write(&tmp, contents)
        .await
        .map_err(|e| VoiceGenError::io(Some(tmp.clone()), e))?;
    tokio::fs::rename(&tmp, path)
        .await
        .map_err(|e| VoiceGenError::io(Some(path.to_path_buf()), e))?;
    Ok(())
}
