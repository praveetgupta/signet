#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{mpsc, oneshot, Mutex};

const DEFAULT_TIMEOUT: Duration = Duration::from_secs(30 * 60);

fn engine_source_dir() -> PathBuf {
    if let Ok(path) = std::env::var("SIGNET_ENGINE_DIR") {
        return PathBuf::from(path);
    }

    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../engine")
        .canonicalize()
        .unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../engine"))
}

fn looks_like_executable(path: &PathBuf) -> bool {
    let mut file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(_) => return false,
    };
    let mut magic = [0_u8; 4];
    if std::io::Read::read_exact(&mut file, &mut magic).is_err() {
        return false;
    }
    matches!(
        magic,
        [0x7f, b'E', b'L', b'F']
            | [b'M', b'Z', _, _]
            | [b'#', b'!', _, _]
            | [0xfe, 0xed, 0xfa, 0xce]
            | [0xfe, 0xed, 0xfa, 0xcf]
            | [0xce, 0xfa, 0xed, 0xfe]
            | [0xcf, 0xfa, 0xed, 0xfe]
            | [0xca, 0xfe, 0xba, 0xbe]
            | [0xca, 0xfe, 0xba, 0xbf]
    )
}

fn bundled_engine_binary() -> Option<PathBuf> {
    let executable = std::env::current_exe().ok()?;
    let directory = executable.parent()?;
    let name = if cfg!(windows) {
        "signet-engine.exe"
    } else {
        "signet-engine"
    };
    let candidate = directory.join(name);
    (candidate.exists() && looks_like_executable(&candidate)).then_some(candidate)
}

fn python_engine_command(python: String) -> Command {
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

fn source_engine_present() -> bool {
    engine_source_dir()
        .join("signet_engine")
        .join("__main__.py")
        .exists()
}

fn engine_command() -> Command {
    if let Ok(binary) = std::env::var("SIGNET_ENGINE_BIN") {
        let mut command = Command::new(binary);
        command.arg("serve");
        return command;
    }

    if let Ok(python) = std::env::var("SIGNET_ENGINE_PYTHON") {
        return python_engine_command(python);
    }

    // In a source checkout, the Python tree is the engine under development. A
    // sidecar copied into target/ is only a packaging artifact and can easily be
    // stale, so it must not shadow the source run. Packaged builds do not carry
    // that source tree and fall through to their real bundled engine.
    if source_engine_present() {
        return python_engine_command(if cfg!(windows) {
            "python".to_string()
        } else {
            "python3".to_string()
        });
    }

    if let Some(binary) = bundled_engine_binary() {
        let mut command = Command::new(binary);
        command.arg("serve");
        return command;
    }

    python_engine_command(if cfg!(windows) {
        "python".to_string()
    } else {
        "python3".to_string()
    })
}

type EngineResult = Result<Value, String>;

struct QueuedRequest {
    id: String,
    args: Vec<String>,
    env: HashMap<String, String>,
    timeout: Duration,
    respond: oneshot::Sender<EngineResult>,
}

struct ActiveRequest {
    request: QueuedRequest,
    started: Instant,
}

enum EngineCommand {
    Request(QueuedRequest),
    Cancel {
        request_id: String,
        respond: oneshot::Sender<bool>,
    },
    Restart {
        respond: oneshot::Sender<Result<(), String>>,
    },
}

enum ProcessEvent {
    Line { generation: u64, line: String },
    Closed { generation: u64 },
}

struct EngineProcess {
    generation: u64,
    child: Child,
    stdin: ChildStdin,
    stderr: Arc<Mutex<String>>,
}

pub struct EngineManager {
    sender: mpsc::Sender<EngineCommand>,
}

impl EngineManager {
    fn start(app: AppHandle) -> Self {
        let (sender, receiver) = mpsc::channel(64);
        let (process_sender, process_receiver) = mpsc::channel(256);
        tauri::async_runtime::spawn(async move {
            EngineActor::new(app, receiver, process_sender, process_receiver)
                .run()
                .await;
        });
        Self { sender }
    }
}

struct EngineActor {
    app: AppHandle,
    receiver: mpsc::Receiver<EngineCommand>,
    process_sender: mpsc::Sender<ProcessEvent>,
    process_receiver: mpsc::Receiver<ProcessEvent>,
    process: Option<EngineProcess>,
    generation: u64,
    active: Option<ActiveRequest>,
    queue: VecDeque<QueuedRequest>,
}

impl EngineActor {
    fn new(
        app: AppHandle,
        receiver: mpsc::Receiver<EngineCommand>,
        process_sender: mpsc::Sender<ProcessEvent>,
        process_receiver: mpsc::Receiver<ProcessEvent>,
    ) -> Self {
        Self {
            app,
            receiver,
            process_sender,
            process_receiver,
            process: None,
            generation: 0,
            active: None,
            queue: VecDeque::new(),
        }
    }

    async fn run(mut self) {
        let mut tick = tokio::time::interval(Duration::from_millis(500));
        loop {
            tokio::select! {
                command = self.receiver.recv() => {
                    let Some(command) = command else { break };
                    self.handle_command(command).await;
                }
                event = self.process_receiver.recv() => {
                    let Some(event) = event else { break };
                    self.handle_process_event(event).await;
                }
                _ = tick.tick() => {
                    self.maintain().await;
                }
            }
        }
    }

    async fn handle_command(&mut self, command: EngineCommand) {
        match command {
            EngineCommand::Request(request) => {
                self.queue.push_back(request);
                self.start_queued_requests().await;
            }
            EngineCommand::Cancel {
                request_id,
                respond,
            } => {
                let cancelled = self
                    .cancel_request(&request_id, "cancelled by the user")
                    .await;
                let _ = respond.send(cancelled);
            }
            EngineCommand::Restart { respond } => {
                self.stop_process().await;
                if let Some(active) = self.active.take() {
                    let _ = active
                        .request
                        .respond
                        .send(Err("The engine was restarted".to_string()));
                }
                while let Some(queued) = self.queue.pop_front() {
                    let _ = queued
                        .respond
                        .send(Err("The engine was restarted".to_string()));
                }
                let result = self.spawn_process().await.map(|_| ());
                let _ = respond.send(result);
            }
        }
    }

    async fn handle_process_event(&mut self, event: ProcessEvent) {
        match event {
            ProcessEvent::Line { generation, line } => {
                if self.process.as_ref().map(|process| process.generation) != Some(generation) {
                    return;
                }
                self.handle_engine_line(line).await;
            }
            ProcessEvent::Closed { generation } => {
                if self.process.as_ref().map(|process| process.generation) != Some(generation) {
                    return;
                }
                let stderr = self.stop_process().await;
                if let Some(active) = self.active.take() {
                    let mut message =
                        "The Signet engine stopped before returning a result".to_string();
                    if !stderr.trim().is_empty() {
                        message.push_str("\n\nEngine diagnostics:\n");
                        message.push_str(stderr.trim());
                    }
                    let _ = active
                        .request
                        .respond
                        .send(Err(redact_text(&message, &active.request.env)));
                }
                self.start_queued_requests().await;
            }
        }
    }

    async fn handle_engine_line(&mut self, line: String) {
        let frame: Value = match serde_json::from_str(&line) {
            Ok(frame) => frame,
            Err(_) => return,
        };
        let frame_type = frame
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        match frame_type.as_str() {
            "ready" | "event" | "progress" => {
                self.emit_frame(&frame_type, frame);
            }
            "result" => {
                let Some(active) = self.active.as_ref() else {
                    return;
                };
                if frame.get("id").and_then(Value::as_str) != Some(active.request.id.as_str()) {
                    return;
                }
                let active = self.active.take().expect("active request checked above");
                if frame.get("ok").and_then(Value::as_bool).unwrap_or(false) {
                    let _ = active
                        .request
                        .respond
                        .send(Ok(frame.get("data").cloned().unwrap_or(Value::Null)));
                } else {
                    let message = frame
                        .get("error")
                        .and_then(Value::as_str)
                        .unwrap_or("The engine reported an unknown error");
                    let _ = active
                        .request
                        .respond
                        .send(Err(redact_text(message, &active.request.env)));
                }
                self.start_queued_requests().await;
            }
            _ => {}
        }
    }

    fn emit_frame(&self, frame_type: &str, frame: Value) {
        let secrets = self
            .active
            .as_ref()
            .map(|active| active.request.env.clone())
            .unwrap_or_default();
        let redacted = redact_json(&frame, &secrets);
        let event_name = match frame_type {
            "ready" => "engine-ready",
            "event" => "engine-event",
            "progress" => "engine-progress",
            _ => "engine-event",
        };
        let _ = self.app.emit(event_name, redacted);
    }

    async fn maintain(&mut self) {
        self.queue.retain(|request| !request.respond.is_closed());
        let cancel_reason = self.active.as_ref().and_then(|active| {
            if active.request.respond.is_closed() {
                Some("cancelled because the caller went away".to_string())
            } else if active.started.elapsed() > active.request.timeout {
                Some(format!(
                    "timed out after {} seconds",
                    active.request.timeout.as_secs()
                ))
            } else {
                None
            }
        });
        if let Some(reason) = cancel_reason {
            if let Some(id) = self.active.as_ref().map(|active| active.request.id.clone()) {
                self.cancel_request(&id, &reason).await;
            }
        }
        self.start_queued_requests().await;
    }

    async fn cancel_request(&mut self, request_id: &str, reason: &str) -> bool {
        if let Some(index) = self
            .queue
            .iter()
            .position(|request| request.id == request_id)
        {
            if let Some(request) = self.queue.remove(index) {
                let _ = request.respond.send(Err(reason.to_string()));
                return true;
            }
        }
        if self
            .active
            .as_ref()
            .map(|active| active.request.id == request_id)
            .unwrap_or(false)
        {
            if let Some(active) = self.active.take() {
                let _ = active.request.respond.send(Err(reason.to_string()));
            }
            self.stop_process().await;
            self.start_queued_requests().await;
            return true;
        }
        false
    }

    async fn start_queued_requests(&mut self) {
        while self.active.is_none() {
            let Some(request) = self.queue.pop_front() else {
                break;
            };
            if request.respond.is_closed() {
                continue;
            }
            if let Err(error) = self.write_request(&request).await {
                let _ = request.respond.send(Err(error));
                continue;
            }
            self.active = Some(ActiveRequest {
                request,
                started: Instant::now(),
            });
        }
    }

    async fn write_request(&mut self, request: &QueuedRequest) -> Result<(), String> {
        self.ensure_process().await?;
        let process = self
            .process
            .as_mut()
            .ok_or_else(|| "The engine process is not running".to_string())?;
        let payload = json!({
            "id": request.id,
            "args": request.args,
            "env": request.env,
        });
        let mut line = serde_json::to_string(&payload)
            .map_err(|error| format!("Could not encode the engine request: {error}"))?;
        line.push('\n');
        process
            .stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|error| format!("Could not write to the engine: {error}"))?;
        process
            .stdin
            .flush()
            .await
            .map_err(|error| format!("Could not flush the engine request: {error}"))?;
        Ok(())
    }

    async fn ensure_process(&mut self) -> Result<(), String> {
        if self.process.is_none() {
            self.spawn_process().await?;
        }
        Ok(())
    }

    async fn spawn_process(&mut self) -> Result<(), String> {
        self.generation = self.generation.wrapping_add(1);
        let generation = self.generation;
        let mut command = engine_command();
        command.stdin(std::process::Stdio::piped());
        command.stdout(std::process::Stdio::piped());
        command.stderr(std::process::Stdio::piped());
        command.kill_on_drop(true);
        #[cfg(unix)]
        command.process_group(0);

        let mut child = command
            .spawn()
            .map_err(|error| format!("Could not start the Signet engine: {error}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Could not open the engine input channel".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Could not open the engine output channel".to_string())?;
        let stderr = child.stderr.take();
        let stderr_buffer = Arc::new(Mutex::new(String::new()));

        if let Some(stderr) = stderr {
            let stderr_buffer = Arc::clone(&stderr_buffer);
            tokio::spawn(async move {
                let mut reader = BufReader::new(stderr).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    let mut captured = stderr_buffer.lock().await;
                    if captured.len() < 32_000 {
                        captured.push_str(&line);
                        captured.push('\n');
                    }
                }
            });
        }

        let sender = self.process_sender.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            loop {
                match lines.next_line().await {
                    Ok(Some(line)) => {
                        if sender
                            .send(ProcessEvent::Line { generation, line })
                            .await
                            .is_err()
                        {
                            break;
                        }
                    }
                    _ => {
                        let _ = sender.send(ProcessEvent::Closed { generation }).await;
                        break;
                    }
                }
            }
        });

        self.process = Some(EngineProcess {
            generation,
            child,
            stdin,
            stderr: stderr_buffer,
        });
        Ok(())
    }

    async fn stop_process(&mut self) -> String {
        let Some(mut process) = self.process.take() else {
            return String::new();
        };
        let _ = process.stdin.write_all(b"{\"type\":\"shutdown\"}\n").await;
        let _ = process.stdin.flush().await;
        drop(process.stdin);
        let exited = tokio::time::timeout(Duration::from_secs(2), process.child.wait()).await;
        if exited.is_err() {
            kill_process_tree(&mut process.child).await;
        }
        let stderr = process.stderr.lock().await.clone();
        redact_text(&stderr, &HashMap::new())
    }
}

async fn kill_process_tree(child: &mut Child) {
    if let Some(pid) = child.id() {
        #[cfg(unix)]
        {
            let group = format!("-{pid}");
            let _ = Command::new("kill")
                .args(["-KILL", group.as_str()])
                .status()
                .await;
        }
        #[cfg(windows)]
        {
            let pid_text = pid.to_string();
            let _ = Command::new("taskkill")
                .args(["/PID", pid_text.as_str(), "/T", "/F"])
                .status()
                .await;
        }
    }
    let _ = child.kill().await;
}

fn redact_text(text: &str, env: &HashMap<String, String>) -> String {
    let mut redacted = text.to_string();
    for value in env.values() {
        if value.len() >= 4 {
            redacted = redacted.replace(value, "••••••••");
        }
    }
    redacted
}

fn redact_json(value: &Value, env: &HashMap<String, String>) -> Value {
    match value {
        Value::String(text) => Value::String(redact_text(text, env)),
        Value::Array(items) => {
            Value::Array(items.iter().map(|item| redact_json(item, env)).collect())
        }
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(key, item)| (key.clone(), redact_json(item, env)))
                .collect(),
        ),
        _ => value.clone(),
    }
}

#[tauri::command]
async fn engine_request(
    state: State<'_, EngineManager>,
    args: Vec<String>,
    env: Option<HashMap<String, String>>,
    request_id: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<Value, String> {
    let (respond, receiver) = oneshot::channel();
    let request = QueuedRequest {
        id: request_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
        args,
        env: env.unwrap_or_default(),
        timeout: timeout_ms
            .map(Duration::from_millis)
            .unwrap_or(DEFAULT_TIMEOUT),
        respond,
    };
    state
        .sender
        .send(EngineCommand::Request(request))
        .await
        .map_err(|_| "The engine supervisor is not running".to_string())?;
    receiver
        .await
        .map_err(|_| "The engine supervisor dropped the request".to_string())?
}

#[tauri::command]
async fn engine_cancel(
    state: State<'_, EngineManager>,
    request_id: String,
) -> Result<bool, String> {
    let (respond, receiver) = oneshot::channel();
    state
        .sender
        .send(EngineCommand::Cancel {
            request_id,
            respond,
        })
        .await
        .map_err(|_| "The engine supervisor is not running".to_string())?;
    receiver
        .await
        .map_err(|_| "The engine supervisor dropped the cancellation".to_string())
}

#[tauri::command]
async fn open_verified_installer(path: String, sha256: String) -> Result<(), String> {
    let candidate = PathBuf::from(path);
    let canonical = candidate
        .canonicalize()
        .map_err(|error| format!("The verified installer is no longer available: {error}"))?;
    if canonical.file_name().and_then(|name| name.to_str()) != Some("iTunes64Setup.exe") {
        return Err(
            "Refusing to open a file that is not Apple's verified iTunes installer".to_string(),
        );
    }
    let bytes = tokio::fs::read(&canonical)
        .await
        .map_err(|error| format!("Could not read the verified installer: {error}"))?;
    let actual = Sha256::digest(&bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    if !actual.eq_ignore_ascii_case(&sha256) {
        return Err(
            "The installer changed after verification, so Signet will not open it".to_string(),
        );
    }

    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg(&canonical)
            .spawn()
            .map_err(|error| format!("Could not open the verified installer: {error}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = canonical;
        Err("Apple's iTunes installer can only be opened on Windows".to_string())
    }
}

#[tauri::command]
async fn engine_restart(state: State<'_, EngineManager>) -> Result<(), String> {
    let (respond, receiver) = oneshot::channel();
    state
        .sender
        .send(EngineCommand::Restart { respond })
        .await
        .map_err(|_| "The engine supervisor is not running".to_string())?;
    receiver
        .await
        .map_err(|_| "The engine supervisor dropped the restart request".to_string())?
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(EngineManager::start(app.handle().clone()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            engine_request,
            engine_cancel,
            open_verified_installer,
            engine_restart
        ])
        .run(tauri::generate_context!())
        .expect("error while running Signet");
}
