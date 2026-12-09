use std::env;
use std::fs;
use std::path::PathBuf;

fn ensure_engine_sidecar_placeholder() {
    let target = env::var("TARGET").expect("TARGET is set for build scripts");
    let extension = if target.contains("windows") {
        ".exe"
    } else {
        ""
    };
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("binaries")
        .join(format!("signet-engine-{target}{extension}"));
    if path.exists() {
        return;
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).expect("create sidecar directory");
    }
    fs::write(
        &path,
        "Signet release builds replace this placeholder with the frozen engine.\n",
    )
    .expect("write engine sidecar placeholder");
}

fn main() {
    ensure_engine_sidecar_placeholder();
    tauri_build::build()
}
