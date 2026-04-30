pub mod audio;
pub mod cli;
pub mod config;
pub mod minimax;
pub mod models;
pub mod services;
pub mod store;

pub use services::{VoiceGen, VoiceGenConfig};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
