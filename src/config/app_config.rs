use std::collections::BTreeMap;
use std::path::Path;

use crate::config::ConfigPaths;
use crate::models::{Result, VoiceGenError};
use crate::store::atomic::atomic_write;

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct AppConfig {
    pub api_key: Option<String>,
    pub base_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DotEnvMigration {
    pub migrated: bool,
    pub reason: Option<String>,
}

impl AppConfig {
    pub async fn load(paths: &ConfigPaths) -> Result<Self> {
        if !paths.config.exists() {
            return Ok(Self::default());
        }
        let raw = tokio::fs::read_to_string(&paths.config)
            .await
            .map_err(|e| VoiceGenError::io(Some(paths.config.clone()), e))?;
        Ok(serde_json::from_str(&raw).unwrap_or_default())
    }

    pub async fn save(&self, paths: &ConfigPaths) -> Result<()> {
        let json = serde_json::to_string_pretty(self)? + "\n";
        atomic_write(&paths.config, json).await
    }
}

pub async fn migrate_dotenv(paths: &ConfigPaths, repo_dir: &Path) -> Result<DotEnvMigration> {
    let env_path = repo_dir.join(".env");
    if !env_path.exists() {
        return Ok(DotEnvMigration {
            migrated: false,
            reason: Some("no .env".to_string()),
        });
    }

    let existing = AppConfig::load(paths).await?;
    if existing.api_key.is_some() {
        return Ok(DotEnvMigration {
            migrated: false,
            reason: Some("config exists".to_string()),
        });
    }

    let raw = tokio::fs::read_to_string(&env_path)
        .await
        .map_err(|e| VoiceGenError::io(Some(env_path.clone()), e))?;
    let env = parse_dotenv(&raw);
    let api_key = env.get("MINIMAX_API_KEY").cloned();
    if api_key.as_deref().is_none() || api_key.as_deref() == Some("replace_me") {
        return Ok(DotEnvMigration {
            migrated: false,
            reason: Some("no api key".to_string()),
        });
    }

    AppConfig {
        api_key,
        base_url: env
            .get("MINIMAX_BASE_URL")
            .cloned()
            .or_else(|| Some("https://api.minimaxi.com".to_string())),
    }
    .save(paths)
    .await?;

    Ok(DotEnvMigration {
        migrated: true,
        reason: None,
    })
}

fn parse_dotenv(text: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let Some((key, raw_value)) = trimmed.split_once('=') else {
            continue;
        };
        let key = key.trim();
        if key.is_empty() {
            continue;
        }
        let mut value = raw_value.trim().to_string();
        if (value.starts_with('"') && value.ends_with('"'))
            || (value.starts_with('\'') && value.ends_with('\''))
        {
            value = value[1..value.len() - 1].to_string();
        }
        out.insert(key.to_string(), value);
    }
    out
}
