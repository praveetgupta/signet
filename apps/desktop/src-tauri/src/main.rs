#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

fn engine_source_dir() -> PathBuf {
    if let Ok(path) = std::env::var("SIGNET_ENGINE_DIR") {
        return PathBuf::from(path);
    }

    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../engine")
        .canonicalize()
        .unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../engine"))
}

fn engine_command() -> Command {
    if let Ok(binary) = std::env::var("SIGNET_ENGINE_BIN") {
        let mut command = Command::new(binary);
        command.arg("serve");
        return command;
    }

    let python = std::env::var("SIGNET_ENGINE_PYTHON").unwrap_or_else(|_| {
        if cfg!(windows) {
            "python".to_string()
        } else {
            "python3".to_string()
        }
    });
    let mut command = Command::new(python);
    command.args(["-m", "signet_engine", "serve"]);

    let engine_dir = engine_source_dir();
    let pythonpath = match std::env::var_os("PYTHONPATH") {
        Some(existing) => std::env::join_paths([engine_dir.as_os_str(), existing.as_os_str()])
            .unwrap_or_else(|_| engine_dir.as_os_str().to_os_string()),
        None => engine_dir.as_os_str().to_os_string(),
    };
    command.env("PYTHONPATH", pythonpath);
    command.env("PYTHONUNBUFFERED", "1");
    command
}

#[tauri::command]
async fn engine_request(
    app: AppHandle,
    args: Vec<String>,
    env: Option<HashMap<String, String>>,
) -> Result<Value, String> {
    let request_id = uuid::Uuid::new_v4().to_string();
    let mut command = engine_command();
    command.stdin(std::process::Stdio::piped());
    command.stdout(std::process::Stdio::piped());
    command.stderr(std::process::Stdio::piped());
    command.kill_on_drop(true);

    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start the Signet engine: {error}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Could not open the engine input channel".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Could not open the engine output channel".to_string())?;
    let stderr = child.stderr.take();
    let mut lines = BufReader::new(stdout).lines();

    let request = json!({
        "id": request_id,
        "args": args,
        "env": env.unwrap_or_default(),
    });
    let mut request_line = serde_json::to_string(&request)
        .map_err(|error| format!("Could not encode the engine request: {error}"))?;
    request_line.push('\n');
    stdin
        .write_all(request_line.as_bytes())
        .await
        .map_err(|error| format!("Could not write to the engine: {error}"))?;
    stdin
        .flush()
        .await
        .map_err(|error| format!("Could not flush the engine request: {error}"))?;

    let stderr_task = tokio::spawn(async move {
        let mut captured = String::new();
        if let Some(stderr) = stderr {
            let mut reader = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                if captured.len() < 32_000 {
                    captured.push_str(&line);
                    captured.push('\n');
                }
            }
        }
        captured
    });

    let result = loop {
        let line = match lines.next_line().await {
            Ok(Some(line)) => line,
            Ok(None) => break Err("The engine stopped before returning a result".to_string()),
            Err(error) => break Err(format!("Could not read from the engine: {error}")),
        };
        let frame: Value = match serde_json::from_str(&line) {
            Ok(frame) => frame,
            Err(_) => continue,
        };
        let frame_type = frame.get("type").and_then(Value::as_str).unwrap_or("");
        match frame_type {
            "ready" => {
                let _ = app.emit("engine-ready", frame.clone());
            }
            "event" => {
                let _ = app.emit("engine-event", frame.clone());
            }
            "progress" => {
                let _ = app.emit("engine-progress", frame.clone());
            }
            "result" if frame.get("id").and_then(Value::as_str) == Some(request_id.as_str()) => {
                if frame.get("ok").and_then(Value::as_bool).unwrap_or(false) {
                    break Ok(frame.get("data").cloned().unwrap_or(Value::Null));
                }
                let message = frame
                    .get("error")
                    .and_then(Value::as_str)
                    .unwrap_or("The engine reported an unknown error")
                    .to_string();
                break Err(message);
            }
            _ => {}
        }
    };

    let shutdown = serde_json::to_string(&json!({"type": "shutdown"})).unwrap() + "\n";
    let _ = stdin.write_all(shutdown.as_bytes()).await;
    let _ = stdin.flush().await;
    drop(stdin);

    let wait_result = tokio::time::timeout(std::time::Duration::from_secs(2), child.wait()).await;
    if wait_result.is_err() {
        let _ = child.kill().await;
    }
    let stderr_text = stderr_task.await.unwrap_or_default();

    result.map_err(|error| {
        if stderr_text.trim().is_empty() {
            error
        } else {
            format!("{error}\n\nEngine diagnostics:\n{}", stderr_text.trim())
        }
    })
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![engine_request])
        .run(tauri::generate_context!())
        .expect("error while running Signet");
}
