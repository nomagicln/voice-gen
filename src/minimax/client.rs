use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use serde::de::DeserializeOwned;

use crate::models::{Result, VoiceGenError};

#[derive(Debug, Clone)]
pub struct MiniMaxClient {
    http: reqwest::Client,
    api_key: String,
    base_url: String,
}

impl MiniMaxClient {
    pub fn new(api_key: String, base_url: String) -> Self {
        Self {
            http: reqwest::Client::builder()
                .no_proxy()
                .build()
                .expect("build reqwest client"),
            api_key,
            base_url,
        }
    }

    pub fn api_key(&self) -> &str {
        &self.api_key
    }

    pub fn base_url(&self) -> &str {
        &self.base_url
    }

    pub async fn get_json<T>(&self, path: &str, query: &[(&str, &str)]) -> Result<T>
    where
        T: DeserializeOwned,
    {
        let response = self
            .http
            .get(self.url(path))
            .headers(self.auth_headers()?)
            .query(query)
            .send()
            .await
            .map_err(|e| VoiceGenError::Http(e.to_string()))?;
        self.parse_json(response).await
    }

    pub async fn post_json<T, B>(&self, path: &str, body: &B) -> Result<T>
    where
        T: DeserializeOwned,
        B: serde::Serialize + ?Sized,
    {
        let response = self
            .http
            .post(self.url(path))
            .headers(self.auth_headers()?)
            .json(body)
            .send()
            .await
            .map_err(|e| VoiceGenError::Http(e.to_string()))?;
        self.parse_json(response).await
    }

    pub async fn post_multipart<T>(&self, path: &str, form: reqwest::multipart::Form) -> Result<T>
    where
        T: DeserializeOwned,
    {
        let response = self
            .http
            .post(self.url(path))
            .headers(self.auth_headers()?)
            .multipart(form)
            .send()
            .await
            .map_err(|e| VoiceGenError::Http(e.to_string()))?;
        self.parse_json(response).await
    }

    pub async fn get_bytes(&self, path: &str, query: &[(&str, &str)]) -> Result<Vec<u8>> {
        let response = self
            .http
            .get(self.url(path))
            .headers(self.auth_headers()?)
            .query(query)
            .send()
            .await
            .map_err(|e| VoiceGenError::Http(e.to_string()))?;
        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(VoiceGenError::Http(format!(
                "HTTP {}: {}",
                status,
                body.chars().take(500).collect::<String>()
            )));
        }
        Ok(response
            .bytes()
            .await
            .map_err(|e| VoiceGenError::Http(e.to_string()))?
            .to_vec())
    }

    fn url(&self, path: &str) -> String {
        format!("{}{}", self.base_url.trim_end_matches('/'), path)
    }

    fn auth_headers(&self) -> Result<HeaderMap> {
        if self.api_key.is_empty() {
            return Err(VoiceGenError::ConfigMissing);
        }
        let mut headers = HeaderMap::new();
        headers.insert(
            AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {}", self.api_key))
                .map_err(|e| VoiceGenError::InvalidInput(e.to_string()))?,
        );
        Ok(headers)
    }

    async fn parse_json<T>(&self, response: reqwest::Response) -> Result<T>
    where
        T: DeserializeOwned,
    {
        let status = response.status();
        let text = response
            .text()
            .await
            .map_err(|e| VoiceGenError::Http(e.to_string()))?;
        if !status.is_success() {
            return Err(VoiceGenError::Http(format!(
                "HTTP {}: {}",
                status,
                text.chars().take(500).collect::<String>()
            )));
        }

        let value: serde_json::Value = serde_json::from_str(&text)?;
        if let Some(base) = value.get("base_resp").and_then(|v| v.as_object()) {
            let code = base
                .get("status_code")
                .and_then(|v| v.as_i64())
                .unwrap_or(0);
            if code != 0 {
                let message = base
                    .get("status_msg")
                    .and_then(|v| v.as_str())
                    .unwrap_or("unknown")
                    .to_string();
                return Err(VoiceGenError::MiniMax { code, message });
            }
        }

        Ok(serde_json::from_value(value)?)
    }
}
