// Sage desktop shell. Rust does OS work only: it runs `sage --rpc` (Pi's JSONL protocol on stdio) and pipes lines
// between it and the webview. The frontend speaks Pi's RPC protocol directly; there is no Sage-specific API layer.
use serde::Serialize;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, SystemTime};
use tauri::{DragDropEvent, Emitter, Manager, RunEvent, WindowEvent};
mod source_reader;

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
enum Sidecar {
    Starting,
    Ready { notice: Option<String> },
    Exited { code: Option<i32>, log: String },
}

#[derive(Default)]
struct Inner {
    child: Option<Child>,
    stdin: Option<mpsc::SyncSender<RpcWrite>>,
    status: Option<Sidecar>,
    log: Vec<String>,
    generation: u64,
}
#[derive(Clone, Default)]
struct Shared(Arc<Mutex<Inner>>, Arc<Mutex<()>>);

const LOG_LINES: usize = 40;

/// ~/.sage/runtime: the installed app's writable copy of the tutor and its packages, so `sage update` can update Pi.
fn sage_home() -> PathBuf {
    std::env::var_os("SAGE_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(
                std::env::var_os("USERPROFILE")
                    .or_else(|| std::env::var_os("HOME"))
                    .unwrap_or_default(),
            )
            .join(".sage")
        })
}

fn runtime_dir() -> PathBuf {
    sage_home().join("runtime")
}

#[tauri::command]
async fn read_study_file(path: PathBuf) -> Result<tauri::ipc::Response, String> {
    let home = sage_home().canonicalize().map_err(|e| e.to_string())?;
    let file = path.canonicalize().map_err(|e| e.to_string())?;
    let allowed = [home.join("sources"), home.join("study").join("resources")];
    if !file
        .extension()
        .is_some_and(|e| {
            ["pdf", "md", "markdown", "txt", "png", "jpg", "jpeg", "gif", "webp", "svg"]
                .iter()
                .any(|ok| e.eq_ignore_ascii_case(ok))
        })
        || !allowed
            .iter()
            .filter_map(|root| root.canonicalize().ok())
            .any(|root| root.starts_with(&home) && file.starts_with(root))
    {
        return Err("Select an attached or generated PDF, Markdown, text or picture file".into());
    }
    const MAX: u64 = 100 * 1024 * 1024;
    let input = std::fs::File::open(file).map_err(|e| e.to_string())?;
    if !input.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("The file is not a regular file".into());
    }
    let mut bytes = Vec::new();
    input
        .take(MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX {
        return Err("This file is too large to preview".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}

/// Save a listening recap's audio as a .wav beside its script (`<name>.listen.md` → `<name>.wav`), only inside Sage's
/// generated resources. The body is the WAV bytes; the `script` header is the script's path as a JSON string.
#[tauri::command]
async fn save_recap_audio(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Send the audio as raw bytes".into());
    };
    // The optional `ext` header saves a recap video (.mp4 or .webm) instead of the audio.
    let ext = match request.headers().get("ext").and_then(|v| v.to_str().ok()) {
        None | Some("wav") => "wav",
        Some("mp4") => "mp4",
        Some("webm") => "webm",
        Some(_) => return Err("Save a .wav, .mp4 or .webm file".into()),
    };
    if ext == "wav" && (bytes.len() < 44 || &bytes[..4] != b"RIFF" || &bytes[8..12] != b"WAVE") {
        return Err("The audio is not a WAV file".into());
    }
    if bytes.is_empty() {
        return Err("The file is empty".into());
    }
    let script = request
        .headers()
        .get("script")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| serde_json::from_str::<String>(s).ok())
        .ok_or("Name the listening recap")?;
    let root = sage_home().join("study").join("resources").canonicalize().map_err(|e| e.to_string())?;
    let script = PathBuf::from(script).canonicalize().map_err(|e| e.to_string())?;
    let name = script
        .file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_suffix(".listen.md"))
        .filter(|_| script.starts_with(&root))
        .ok_or("Select a listening recap that Sage made")?;
    let out = script.with_file_name(format!("{name}.{ext}"));
    std::fs::write(&out, bytes).map_err(|e| e.to_string())?;
    Ok(out.to_string_lossy().into_owned())
}

#[derive(Default)]
struct DroppedFiles(Mutex<Vec<PathBuf>>);

/// Read a picture from the latest native drop. Each path is authorized for one read.
#[tauri::command]
async fn read_image(
    path: PathBuf,
    dropped: tauri::State<'_, DroppedFiles>,
) -> Result<tauri::ipc::Response, String> {
    let path = {
        let mut paths = dropped.0.lock().unwrap();
        let i = paths
            .iter()
            .position(|p| p == &path)
            .ok_or("Drop the image into Sage first")?;
        paths.swap_remove(i)
    };
    const MAX: u64 = 20 * 1024 * 1024;
    let image = path.extension().and_then(|e| e.to_str()).is_some_and(|e| {
        ["png", "jpg", "jpeg", "gif", "webp", "bmp"]
            .iter()
            .any(|x| e.eq_ignore_ascii_case(x))
    });
    if !image {
        return Err("Not an image".into());
    }
    let input = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    if !input.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("The image is not a regular file".into());
    }
    let mut bytes = Vec::new();
    input
        .take(MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX {
        return Err("This image is too large to attach".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}

/// Unpack the installer's tutor.tgz (scripts/sidecar.ts) into the runtime when the app was rebuilt (stamp.txt differs).
/// Same dependency resolution as the last copy: keep the runtime packages, including local Pi updates.
fn sync_runtime(
    res: &Path,
    rt: &Path,
    apply: impl Fn(&Path, &[String]) -> std::io::Result<PathBuf>,
) -> std::io::Result<Option<String>> {
    let read = |p: PathBuf| std::fs::read(p).ok();
    let modules = rt.join("node_modules");
    let stamp = std::fs::read(res.join("stamp.txt"))?;
    if Some(&stamp) == read(rt.join("stamp.txt")).as_ref() && modules.exists() {
        return Ok(None);
    }
    // Unpack beside the runtime (same drive), then move entries in: a rename, not a second copy.
    let incoming = rt.with_file_name("runtime-incoming");
    let _ = std::fs::remove_dir_all(&incoming);
    std::fs::create_dir_all(&incoming)?;
    // Windows' own tar (bsdtar, in Windows 10 and later): no unpacking code or crate in the app.
    let tar = if cfg!(windows) {
        PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()))
            .join("System32")
            .join("tar.exe")
    } else {
        PathBuf::from("tar")
    };
    let out = no_window(
        Command::new(tar)
            .arg("-xzf")
            .arg(res.join("tutor.tgz"))
            .arg("-C")
            .arg(&incoming),
    )
    .output()?;
    if !out.status.success() {
        return Err(std::io::Error::other(format!(
            "could not unpack tutor.tgz: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        )));
    }
    let shipped = std::fs::read(incoming.join("package.json"))?;
    let lock = std::fs::read(incoming.join("bun.lock"))?;
    let previous = read(rt.join("shipped-package.json"));
    let keep = modules.exists()
        && Some(&shipped) == previous.as_ref()
        && Some(&lock) == read(rt.join("shipped-bun.lock")).as_ref();
    let mut candidate = None;
    let mut notice = None;
    if !keep {
        if let (Some(baseline), Some(local)) = (previous, read(rt.join("package.json"))) {
            let pins = local_pi_pins(&baseline, &local, &shipped);
            if !pins.is_empty() {
                match apply(&incoming, &pins) {
                    Ok(dir) => candidate = Some(dir),
                    Err(_) => notice = Some("Sage could not keep your local Pi update with this release. It loaded the bundled Pi instead. Update Pi again in Settings.".into()),
                }
            }
        }
    }
    std::fs::create_dir_all(rt)?;
    for e in std::fs::read_dir(&incoming)? {
        let e = e?;
        let name = e.file_name();
        let pkgs = matches!(
            name.to_str(),
            Some("node_modules" | "package.json" | "bun.lock")
        );
        if (pkgs && keep) || name == "stamp.txt" || name == "candidate" {
            continue;
        }
        let src = if pkgs {
            candidate
                .as_ref()
                .map(|dir| dir.join(&name))
                .unwrap_or_else(|| e.path())
        } else {
            e.path()
        };
        let dst = rt.join(&name);
        if dst.is_dir() {
            std::fs::remove_dir_all(&dst)?;
        } else if dst.exists() {
            std::fs::remove_file(&dst)?;
        }
        std::fs::rename(src, dst)?;
    }
    std::fs::write(rt.join("shipped-package.json"), shipped)?;
    std::fs::write(rt.join("shipped-bun.lock"), lock)?;
    std::fs::write(rt.join("stamp.txt"), stamp)?; // last: an interrupted unpack is redone on the next start
    let _ = std::fs::remove_dir_all(&incoming);
    Ok(notice)
}

fn local_pi_pins(baseline: &[u8], local: &[u8], shipped: &[u8]) -> Vec<String> {
    let read =
        |bytes: &[u8]| serde_json::from_slice::<serde_json::Value>(bytes).unwrap_or_default();
    let (baseline, local, shipped) = (read(baseline), read(local), read(shipped));
    ["pi-coding-agent", "pi-ai", "pi-tui"]
        .into_iter()
        .filter_map(|name| {
            let name = format!("@earendil-works/{name}");
            let version = local["dependencies"][&name].as_str()?;
            let exact = !version.is_empty()
                && version.starts_with(|c: char| c.is_ascii_digit())
                && version
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || ".-+".contains(c));
            (exact
                && baseline["dependencies"][&name]
                    .as_str()
                    .is_some_and(|v| v != version)
                && shipped["dependencies"][&name].as_str() != Some(version))
            .then(|| format!("{name}@{version}"))
        })
        .collect()
}

fn reapply_pi(incoming: &Path, pins: &[String]) -> std::io::Result<PathBuf> {
    let candidate = incoming.join("candidate");
    std::fs::create_dir(&candidate)?;
    for entry in std::fs::read_dir(incoming)? {
        let entry = entry?;
        if entry.file_type()?.is_file() {
            std::fs::copy(entry.path(), candidate.join(entry.file_name()))?;
        }
    }
    let bun =
        std::env::current_exe()?.with_file_name(if cfg!(windows) { "bun.exe" } else { "bun" });
    // The previous local install populated Bun's cache. Do not hold app startup on network access.
    let install = no_window(
        Command::new(&bun)
            .current_dir(&candidate)
            .args(["add", "--exact", "--offline"])
            .args(pins),
    )
    .output()?;
    if !install.status.success() {
        return Err(std::io::Error::other("could not restore the local Pi pins"));
    }
    let smoke_home = candidate.join("smoke-home");
    let smoke = no_window(
        Command::new(bun)
            .current_dir(&candidate)
            .args(["sage.ts", "--smoke"])
            .env("SAGE_HOME", &smoke_home)
            .env("PI_CODING_AGENT_DIR", smoke_home.join("agent"))
            .env("PI_OFFLINE", "1"),
    )
    .output()?;
    if !smoke.status.success() || !smoke.stdout.starts_with(b"ok") {
        return Err(std::io::Error::other(
            "the locally updated Pi did not pass the startup check",
        ));
    }
    Ok(candidate)
}

/// The tutor command line: Bun on the tutor's source. Debug: the repo's apps/sage with Bun on PATH.
/// Release: bun.exe beside Sage.exe on ~/.sage/runtime.
fn sage(args: &[&str]) -> Command {
    let mut c = if let Ok(cmd) = std::env::var("SAGE_SIDECAR") {
        Command::new(cmd)
    } else {
        let (bun, dir, app_dir) = if cfg!(debug_assertions) {
            (
                PathBuf::from("bun"),
                Path::new(env!("CARGO_MANIFEST_DIR")).join("../../sage"),
                None,
            )
        } else {
            let exe_dir = std::env::current_exe()
                .expect("current exe")
                .parent()
                .expect("exe dir")
                .to_path_buf();
            (
                exe_dir.join(if cfg!(windows) { "bun.exe" } else { "bun" }),
                runtime_dir(),
                Some(exe_dir),
            )
        };
        let (src, min) = (dir.join("sage.ts"), dir.join("sage.min.js"));
        // Rebuild the tutor and Codemode worker at startup so Pi updates are picked up. Pi stays external
        // to the bundle so extensions load against the installed SDK.
        let bundled = args == ["--rpc"]
            && no_window(Command::new(&bun).arg(dir.join("bundle.ts")))
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|s| s.success());
        let mut c = Command::new(&bun);
        c.arg(if bundled { min } else { src });
        if let Some(app_dir) = app_dir {
            // Pi installs packages with "bun" (sage.ts useBundledBun), so the app's Bun goes first on PATH.
            let old = std::env::var_os("PATH").unwrap_or_default();
            let paths = std::iter::once(app_dir).chain(std::env::split_paths(&old));
            c.env("PATH", std::env::join_paths(paths).unwrap_or(old));
            c.env("SAGE_APP", "1");
        }
        c
    };
    c.args(args);
    no_window(&mut c);
    c
}

fn no_window(c: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

#[derive(Serialize)]
struct CmdResult {
    ok: bool,
    output: String,
}

/// `sage update` (Pi + its packages, rolls back on a failed start) or `sage pi <args>` (Pi's own package CLI).
#[tauri::command]
async fn sage_cli(args: Vec<String>) -> Result<CmdResult, String> {
    let ok = matches!(
        args.first().map(String::as_str),
        Some("update") | Some("pi")
    );
    if !ok {
        return Err("only `update` and `pi` are allowed".into());
    }
    let refs: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = sage(&refs)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    let mut output = String::from_utf8_lossy(&out.stdout).into_owned();
    output.push_str(&String::from_utf8_lossy(&out.stderr));
    Ok(CmdResult {
        ok: out.status.success(),
        output,
    })
}

/// Pi's own terminal UI on Sage's settings (`sage pi`): login, /settings, /model and every built-in Pi command.
#[tauri::command]
fn open_pi_terminal() -> Result<(), String> {
    let inner = sage(&["pi"]);
    if !cfg!(windows) {
        return Err("Open a terminal and run: sage pi".into());
    }
    let mut c = Command::new("cmd");
    c.args(["/c", "start", "Sage - Pi"])
        .arg(inner.get_program())
        .args(inner.get_args());
    // Keep the tutor's environment (the app's Bun on PATH, SAGE_APP in the installed app).
    for (k, v) in inner.get_envs() {
        if let Some(v) = v {
            c.env(k, v);
        }
    }
    c.spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn set(app: &tauri::AppHandle, shared: &Shared, gen: u64, s: Sidecar) {
    let mut g = shared.0.lock().unwrap();
    if g.generation != gen {
        return; // a restart superseded this process
    }
    g.status = Some(s.clone());
    drop(g);
    let _ = app.emit("sidecar", s);
}

fn start(app: tauri::AppHandle, shared: Shared) {
    // Startup and restart share the unpack directory. Serialize them off the UI thread.
    let startup = shared.1.clone();
    let _startup = startup.lock().unwrap();
    let gen = {
        let mut g = shared.0.lock().unwrap();
        g.stdin = None;
        if let Some(mut old) = g.child.take() {
            let _ = old.kill();
        }
        g.generation += 1;
        g.log.clear();
        g.status = Some(Sidecar::Starting);
        g.generation
    };
    let _ = app.emit("sidecar", Sidecar::Starting);

    let mut notice = None;
    if !cfg!(debug_assertions) && std::env::var("SAGE_SIDECAR").is_err() {
        let synced = app
            .path()
            .resource_dir()
            .map_err(|e| e.to_string())
            .and_then(|res| {
                sync_runtime(&res, &runtime_dir(), reapply_pi).map_err(|e| e.to_string())
            });
        match synced {
            Ok(message) => notice = message,
            Err(e) => {
                set(
                    &app,
                    &shared,
                    gen,
                    Sidecar::Exited {
                        code: None,
                        log: format!("could not set up ~/.sage/runtime: {e}"),
                    },
                );
                return;
            }
        }
    }

    let mut cmd = sage(&["--rpc"]);
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            set(
                &app,
                &shared,
                gen,
                Sidecar::Exited {
                    code: None,
                    log: format!("could not start Sage: {e}"),
                },
            );
            return;
        }
    };
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let stdin = rpc_writer(child.stdin.take().unwrap());
    {
        let mut g = shared.0.lock().unwrap();
        g.stdin = Some(stdin);
        g.child = Some(child);
    }
    set(&app, &shared, gen, Sidecar::Ready { notice });

    // stdout: one JSON record per LF (Pi's framing). Split on b'\n' only: JSON strings may hold U+2028.
    let (a, s) = (app.clone(), shared.clone());
    std::thread::spawn(move || {
        let mut r = BufReader::new(stdout);
        let mut buf = Vec::new();
        loop {
            buf.clear();
            match r.read_until(b'\n', &mut buf) {
                Ok(0) | Err(_) => break,
                Ok(_) => {}
            }
            if s.0.lock().unwrap().generation != gen {
                break;
            }
            let line = String::from_utf8_lossy(&buf);
            let line = line.trim_end_matches(['\n', '\r']);
            if !line.is_empty() {
                let _ = a.emit("pi", line.to_string());
            }
        }
    });
    let s2 = shared.clone();
    std::thread::spawn(move || {
        let mut text = String::new();
        let mut r = BufReader::new(stderr);
        let mut chunk = [0u8; 4096];
        while let Ok(n) = r.read(&mut chunk) {
            if n == 0 {
                break;
            }
            text.push_str(&String::from_utf8_lossy(&chunk[..n]));
            while let Some(i) = text.find('\n') {
                push_log(&s2, gen, text[..i].to_string());
                text.drain(..=i);
            }
        }
    });
    // Crash watch: poll so the lock never blocks a kill from restart/exit.
    let (a, s) = (app, shared);
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(400));
        let mut g = s.0.lock().unwrap();
        if g.generation != gen {
            return;
        }
        let Some(child) = g.child.as_mut() else {
            return;
        };
        if let Ok(Some(status)) = child.try_wait() {
            g.child = None;
            g.stdin = None;
            let log = g.log.join("\n");
            drop(g);
            set(
                &a,
                &s,
                gen,
                Sidecar::Exited {
                    code: status.code(),
                    log,
                },
            );
            return;
        }
    });
}

fn push_log(s: &Shared, generation: u64, line: String) {
    let mut g = s.0.lock().unwrap();
    if g.generation != generation {
        return;
    }
    g.log.push(line);
    if g.log.len() > LOG_LINES {
        g.log.remove(0);
    }
}

struct RpcWrite {
    line: String,
    done: mpsc::Sender<Result<(), String>>,
}

fn rpc_writer(mut stdin: ChildStdin) -> mpsc::SyncSender<RpcWrite> {
    let (tx, rx) = mpsc::sync_channel::<RpcWrite>(4);
    std::thread::spawn(move || {
        for RpcWrite { line, done } in rx {
            let result = stdin
                .write_all(line.as_bytes())
                .and_then(|_| stdin.write_all(b"\n"))
                .and_then(|_| stdin.flush())
                .map_err(|e| e.to_string());
            let failed = result.is_err();
            let _ = done.send(result);
            if failed {
                break;
            }
        }
    });
    tx
}

/// Queue one RPC record for the current process, then wait off the UI thread for delivery.
#[tauri::command]
async fn pi_send(line: String, shared: tauri::State<'_, Shared>) -> Result<(), String> {
    if line.len() > 32 * 1024 * 1024 || line.contains(['\r', '\n']) {
        return Err("Sage needs one RPC record of at most 32 MB".into());
    }
    let (done, receipt) = mpsc::channel();
    shared
        .0
        .lock()
        .unwrap()
        .stdin
        .as_ref()
        .ok_or("Sage is not running")?
        .try_send(RpcWrite { line, done })
        .map_err(|e| match e {
            mpsc::TrySendError::Full(_) => "Sage is not reading messages. Try restarting it.",
            mpsc::TrySendError::Disconnected(_) => "Sage stopped reading messages.",
        })?;
    tauri::async_runtime::spawn_blocking(move || {
        receipt
            .recv()
            .unwrap_or_else(|_| Err("Sage stopped before sending the message".into()))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn sidecar_status(shared: tauri::State<Shared>) -> Sidecar {
    shared
        .0
        .lock()
        .unwrap()
        .status
        .clone()
        .unwrap_or(Sidecar::Starting)
}

#[tauri::command]
fn sidecar_restart(app: tauri::AppHandle, shared: tauri::State<Shared>) {
    let shared = shared.inner().clone();
    std::thread::spawn(move || start(app, shared));
}

#[derive(Serialize)]
struct SessionInfo {
    path: String,
    modified: u64,
    title: String,
}

/// Pi session files (JSONL) in `dir`, newest first. Title: the session name, else the first learner message.
/// Delete one session file: only a .jsonl file directly in ~/.sage/study-sessions.
#[tauri::command]
async fn delete_session(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let dir = runtime_dir().with_file_name("study-sessions");
    if p.extension().is_none_or(|x| x != "jsonl") || p.parent() != Some(dir.as_path()) {
        return Err("not one of your sessions".into());
    }
    std::fs::remove_file(&p).map_err(|e| e.to_string())
}

#[derive(Clone, Default)]
struct SessionCache(Arc<Mutex<HashMap<PathBuf, CachedTitle>>>);

struct CachedTitle {
    modified: SystemTime,
    size: u64,
    title: String,
}

#[tauri::command]
async fn list_sessions(cache: tauri::State<'_, SessionCache>) -> Result<Vec<SessionInfo>, String> {
    let cache = cache.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        scan_sessions(
            &sage_home().join("study-sessions"),
            &mut cache.0.lock().unwrap(),
            read_title,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

fn scan_sessions(
    dir: &Path,
    cache: &mut HashMap<PathBuf, CachedTitle>,
    title: impl Fn(&Path) -> std::io::Result<String>,
) -> Result<Vec<SessionInfo>, String> {
    let rd = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            cache.clear();
            return Ok(vec![]);
        }
        Err(e) => return Err(e.to_string()),
    };
    let mut next = HashMap::new();
    let mut out = Vec::new();
    for entry in rd.flatten() {
        let path = entry.path();
        if !path.extension().is_some_and(|x| x == "jsonl") {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = meta.modified() else {
            continue;
        };
        let size = meta.len();
        let record = match cache.remove(&path) {
            Some(record) if record.modified == modified && record.size == size => record,
            _ => {
                let Ok(title) = title(&path) else {
                    continue;
                };
                CachedTitle {
                    modified,
                    size,
                    title,
                }
            }
        };
        if !record.title.is_empty() {
            out.push(SessionInfo {
                path: path.to_string_lossy().into_owned(),
                modified: modified
                    .duration_since(SystemTime::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64,
                title: record.title.clone(),
            });
        }
        next.insert(path, record);
    }
    *cache = next;
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(out)
}

fn text_of(c: &serde_json::Value) -> Option<&str> {
    c.as_str()
        .or_else(|| c.as_array()?.iter().find_map(|b| b["text"].as_str()))
}

fn read_title(path: &Path) -> std::io::Result<String> {
    let mut fallback = String::new();
    let mut action = String::new();
    let mut name = String::new();
    for line in BufReader::new(std::fs::File::open(path)?).lines() {
        let line = line?;
        if !line.contains("\"session_info\"") && !fallback.is_empty() {
            continue;
        }
        let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) else {
            continue;
        };
        if v["type"] == "session_info" {
            name = v["name"].as_str().unwrap_or("").trim().to_string();
        }
        // A lesson started from a button (Cram, Learn…) begins with Sage's start message, and the learner may only ever
        // answer question cards: without this, that session had no title and vanished from the list.
        if action.is_empty() && v["type"] == "custom_message" {
            action = text_of(&v["content"]).unwrap_or("").chars().take(80).collect();
        }
        if fallback.is_empty() && v["type"] == "message" && v["message"]["role"] == "user" {
            if let Some(t) = text_of(&v["message"]["content"]) {
                fallback = t.chars().take(80).collect();
            }
        }
    }
    Ok(if !name.is_empty() {
        name
    } else if !fallback.is_empty() {
        fallback
    } else {
        action
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared = Shared::default();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(shared.clone())
        .manage(DroppedFiles::default())
        .manage(SessionCache::default())
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                    *window.state::<DroppedFiles>().0.lock().unwrap() = paths.clone();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            pi_send,
            sidecar_status,
            sidecar_restart,
            sage_cli,
            list_sessions,
            delete_session,
            open_pi_terminal,
            read_study_file,
            save_recap_audio,
            read_image,
            source_reader::source_reader,
            source_reader::save_page_text
        ])
        .setup(|app| {
            let (h, s) = (app.handle().clone(), app.state::<Shared>().inner().clone());
            // Off the main thread so the window paints while Sage warms up.
            std::thread::spawn(move || start(h, s));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");
    app.run(move |_, ev| {
        if let RunEvent::Exit = ev {
            let mut g = shared.0.lock().unwrap();
            g.stdin = None; // EOF asks Pi for an orderly shutdown
            if let Some(mut c) = g.child.take() {
                std::thread::sleep(Duration::from_millis(300));
                let _ = c.kill();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn a_lesson_answered_only_through_cards_keeps_its_title() {
        let dir = std::env::temp_dir().join(format!("sage-session-cards-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("s.jsonl");
        fs::write(&f, "{\"type\":\"session\"}
{\"type\":\"custom_message\",\"customType\":\"sage-action\",\"content\":\"New cram. Lesson apes unit 5\"}
{\"type\":\"message\",\"message\":{\"role\":\"assistant\",\"content\":[]}}
").unwrap();
        assert_eq!(read_title(&f).unwrap(), "New cram. Lesson apes unit 5");
        // A typed message still names the session, as before.
        fs::write(&f, "{\"type\":\"custom_message\",\"content\":\"Resume my lesson\"}
{\"type\":\"message\",\"message\":{\"role\":\"user\",\"content\":\"calc 3\"}}
").unwrap();
        assert_eq!(read_title(&f).unwrap(), "calc 3");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn scan_reuses_titles_and_detects_edits_renames_and_deletions() {
        let dir = std::env::temp_dir().join(format!("sage-session-scan-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.jsonl");
        let b = dir.join("b.jsonl");
        fs::write(&a, "{\"type\":\"session_info\",\"name\":\"A\"}\n").unwrap();
        fs::write(&b, "{\"type\":\"session_info\",\"name\":\"B\"}\n").unwrap();
        let mut cache = HashMap::new();
        assert_eq!(
            scan_sessions(&dir, &mut cache, read_title).unwrap().len(),
            2
        );
        assert_eq!(
            scan_sessions(&dir, &mut cache, |_| panic!("opened unchanged file"))
                .unwrap()
                .len(),
            2
        );
        fs::write(&a, "{\"type\":\"session_info\",\"name\":\"Renamed A\"}\n").unwrap();
        let changed = scan_sessions(&dir, &mut cache, |path| {
            assert_eq!(path, a);
            read_title(path)
        })
        .unwrap();
        assert!(changed.iter().any(|row| row.title == "Renamed A"));
        fs::remove_file(&b).unwrap();
        fs::rename(&a, &b).unwrap();
        let rows = scan_sessions(&dir, &mut cache, read_title).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].title, "Renamed A");
        assert!(!cache.contains_key(&a));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn pipe_test_child() {
        match std::env::var("SAGE_PIPE_TEST").as_deref() {
            Ok("block") => std::thread::sleep(Duration::from_secs(30)),
            Ok("read") => {
                let mut line = String::new();
                std::io::stdin().read_line(&mut line).unwrap();
                assert_eq!(line, "new-generation\n");
            }
            _ => {}
        }
    }

    #[test]
    fn blocked_pipe_stops_with_replaced_child() {
        fn child(mode: &str) -> Child {
            Command::new(std::env::current_exe().unwrap())
                .args(["--exact", "tests::pipe_test_child"])
                .env("SAGE_PIPE_TEST", mode)
                .stdin(Stdio::piped())
                .stdout(Stdio::null())
                .spawn()
                .unwrap()
        }
        let mut old = child("block");
        let old_writer = rpc_writer(old.stdin.take().unwrap());
        let (done, receipt) = mpsc::channel();
        assert!(old_writer
            .try_send(RpcWrite {
                line: "x".repeat(8 * 1024 * 1024),
                done
            })
            .is_ok());
        assert!(matches!(
            receipt.recv_timeout(Duration::from_millis(200)),
            Err(mpsc::RecvTimeoutError::Timeout)
        ));
        old.kill().unwrap();
        old.wait().unwrap();
        assert!(receipt
            .recv_timeout(Duration::from_secs(3))
            .unwrap()
            .is_err());
        let mut new = child("read");
        let writer = rpc_writer(new.stdin.take().unwrap());
        let (done, receipt) = mpsc::channel();
        assert!(writer
            .try_send(RpcWrite {
                line: "new-generation".into(),
                done
            })
            .is_ok());
        assert!(receipt
            .recv_timeout(Duration::from_secs(3))
            .unwrap()
            .is_ok());
        assert!(new.wait().unwrap().success());
    }

    #[test]
    fn runtime_lock_changes_refresh_packages_and_reapply_local_pins() {
        let temp = std::env::temp_dir().join(format!("sage-runtime-sync-{}", std::process::id()));
        let (res, rt, archive) = (temp.join("res"), temp.join("rt"), temp.join("archive"));
        for dir in [&res, &rt, &archive] {
            fs::create_dir_all(dir).unwrap();
        }
        fs::create_dir_all(archive.join("node_modules")).unwrap();
        fs::write(archive.join("node_modules/shipped"), "new").unwrap();
        let manifest = r#"{"dependencies":{"@earendil-works/pi-coding-agent":"1.8.0"}}"#;
        fs::write(archive.join("package.json"), manifest).unwrap();
        fs::write(archive.join("bun.lock"), "new lock").unwrap();
        fs::write(archive.join("stamp.txt"), "new stamp").unwrap();
        fs::write(res.join("stamp.txt"), "new stamp").unwrap();
        let out = Command::new("tar.exe")
            .arg("-czf")
            .arg(res.join("tutor.tgz"))
            .arg("-C")
            .arg(&archive)
            .arg(".")
            .output()
            .unwrap();
        assert!(out.status.success(), "{:?}", out);
        fs::create_dir_all(rt.join("node_modules")).unwrap();
        fs::write(rt.join("node_modules/old"), "old").unwrap();
        fs::write(rt.join("package.json"), manifest).unwrap();
        fs::write(rt.join("shipped-package.json"), manifest).unwrap();
        fs::write(rt.join("shipped-bun.lock"), "old lock").unwrap();
        assert!(sync_runtime(&res, &rt, |_, _| panic!("no local Pi update"))
            .unwrap()
            .is_none());
        assert!(!rt.join("node_modules/old").exists());
        assert_eq!(
            fs::read_to_string(rt.join("shipped-bun.lock")).unwrap(),
            "new lock"
        );
        fs::write(rt.join("stamp.txt"), "old stamp").unwrap();
        fs::write(rt.join("shipped-bun.lock"), "old lock").unwrap();
        let local = manifest.replace("1.8.0", "1.9.0");
        fs::write(rt.join("package.json"), &local).unwrap();
        assert!(sync_runtime(&res, &rt, |incoming, pins| {
            assert_eq!(pins, ["@earendil-works/pi-coding-agent@1.9.0"]);
            let candidate = incoming.join("candidate");
            fs::create_dir_all(candidate.join("node_modules"))?;
            fs::write(candidate.join("package.json"), &local)?;
            fs::write(candidate.join("bun.lock"), "local lock")?;
            Ok(candidate)
        })
        .unwrap()
        .is_none());
        assert_eq!(fs::read_to_string(rt.join("package.json")).unwrap(), local);
        assert_eq!(
            fs::read_to_string(rt.join("shipped-bun.lock")).unwrap(),
            "new lock"
        );
        fs::write(rt.join("stamp.txt"), "old stamp").unwrap();
        fs::write(rt.join("shipped-bun.lock"), "old lock").unwrap();
        assert!(
            sync_runtime(&res, &rt, |_, _| Err(std::io::Error::other("offline")))
                .unwrap()
                .is_some()
        );
        assert_eq!(
            fs::read_to_string(rt.join("package.json")).unwrap(),
            manifest
        );
        fs::remove_dir_all(temp).unwrap();
    }
}
