#[tokio::main]
async fn main() {
    match voice_gen::cli::run().await {
        Ok(code) => std::process::exit(code),
        Err(error) => {
            eprintln!("[error] {error}");
            std::process::exit(voice_gen::cli::exit_code(&error));
        }
    }
}
