// Sage desktop shell. Rust does OS work only: it runs `sage --rpc` (Pi's JSONL protocol on stdio) and pipes lines
// between it and the webview. The frontend speaks Pi's RPC protocol directly; there is no Sage-specific API layer.
use serde::Serialize;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Emitter, Manager, RunEvent};
mod source_reader;

#[derive(Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
enum Sidecar {
    Starting,
    Ready,
    Exited { code: Option<i32>, log: String },
}

#[derive(Default)]
struct Inner {
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    status: Option<Sidecar>,
    log: Vec<String>,
    generation: u64,
}
#[derive(Clone, Default)]
struct Shared(Arc<Mutex<Inner>>);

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
async fn read_study_pdf(path: PathBuf) -> Result<tauri::ipc::Response, String> {
    let home = sage_home().canonicalize().map_err(|e| e.to_string())?;
    let file = path.canonicalize().map_err(|e| e.to_string())?;
    let allowed = [home.join("sources"), home.join("study").join("resources")];
    if !file
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("pdf"))
        || !allowed
            .iter()
            .filter_map(|root| root.canonicalize().ok())
            .any(|root| root.starts_with(&home) && file.starts_with(root))
    {
        return Err("Select an attached or generated PDF".into());
    }
    const MAX: u64 = 100 * 1024 * 1024;
    let input = std::fs::File::open(file).map_err(|e| e.to_string())?;
    if !input.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("The PDF is not a regular file".into());
    }
    let mut bytes = Vec::new();
    input
        .take(MAX + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX {
        return Err("This PDF is too large to preview".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}

/// Unpack the installer's tutor.tgz (scripts/sidecar.ts) into the runtime when the app was rebuilt (stamp.txt differs).
/// Same packages as the last copy: keep the runtime's, which may hold a newer Pi from `sage update`.
fn sync_runtime(res: &Path, rt: &Path) -> std::io::Result<()> {
    let read = |p: PathBuf| std::fs::read(p).ok();
    let modules = rt.join("node_modules");
    if read(res.join("stamp.txt")) == read(rt.join("stamp.txt")) && modules.exists() {
        return Ok(());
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
    let shipped = std::fs::read(incoming.join("package.json"))?; // read now: the loop below moves the file
    let keep = modules.exists() && Some(&shipped) == read(rt.join("shipped-package.json")).as_ref();
    std::fs::create_dir_all(rt)?;
    for e in std::fs::read_dir(&incoming)? {
        let e = e?;
        let name = e.file_name();
        let pkgs = matches!(
            name.to_str(),
            Some("node_modules" | "package.json" | "bun.lock")
        );
        if (pkgs && keep) || name == "stamp.txt" {
            continue;
        }
        let dst = rt.join(&name);
        if dst.is_dir() {
            std::fs::remove_dir_all(&dst)?;
        } else if dst.exists() {
            std::fs::remove_file(&dst)?;
        }
        std::fs::rename(e.path(), dst)?;
    }
    std::fs::write(rt.join("shipped-package.json"), shipped)?;
    std::fs::copy(incoming.join("stamp.txt"), rt.join("stamp.txt"))?; // last: an interrupted unpack is redone on the next start
    let _ = std::fs::remove_dir_all(&incoming);
    Ok(())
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

    if !cfg!(debug_assertions) && std::env::var("SAGE_SIDECAR").is_err() {
        let synced = app
            .path()
            .resource_dir()
            .map_err(|e| e.to_string())
            .and_then(|res| sync_runtime(&res, &runtime_dir()).map_err(|e| e.to_string()));
        if let Err(e) = synced {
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
    {
        let mut g = shared.0.lock().unwrap();
        g.stdin = child.stdin.take();
        g.child = Some(child);
    }
    set(&app, &shared, gen, Sidecar::Ready);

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
                push_log(&s2, text[..i].to_string());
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

fn push_log(s: &Shared, line: String) {
    let mut g = s.0.lock().unwrap();
    g.log.push(line);
    if g.log.len() > LOG_LINES {
        g.log.remove(0);
    }
}

/// Write one RPC record (a JSON object without newlines) to Sage's stdin.
#[tauri::command]
fn pi_send(line: String, shared: tauri::State<Shared>) -> Result<(), String> {
    let mut g = shared.0.lock().unwrap();
    let stdin = g.stdin.as_mut().ok_or("Sage is not running")?;
    stdin
        .write_all(line.as_bytes())
        .and_then(|_| stdin.write_all(b"\n"))
        .and_then(|_| stdin.flush())
        .map_err(|e| e.to_string())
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
    start(app, shared.inner().clone());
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

/// Async: a sync command runs on the main thread, and reading every session file froze the window after each reply.
#[tauri::command]
async fn list_sessions(dir: String) -> Vec<SessionInfo> {
    let Ok(rd) = std::fs::read_dir(&dir) else {
        return vec![];
    };
    let mut out: Vec<SessionInfo> = rd
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "jsonl"))
        .filter_map(|e| {
            let modified = e
                .metadata()
                .ok()?
                .modified()
                .ok()?
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_millis() as u64;
            let file = std::fs::File::open(e.path()).ok()?;
            let mut title = String::new();
            for line in BufReader::new(file).lines().map_while(Result::ok).take(400) {
                let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) else {
                    continue;
                };
                if v["type"] == "session_info" {
                    if let Some(n) = v["name"].as_str() {
                        title = n.to_string();
                        break;
                    }
                }
                if title.is_empty() && v["type"] == "message" && v["message"]["role"] == "user" {
                    let c = &v["message"]["content"];
                    let t = c.as_str().map(str::to_string).or_else(|| {
                        c.as_array()?
                            .iter()
                            .find_map(|b| b["text"].as_str().map(str::to_string))
                    });
                    if let Some(t) = t {
                        title = t.chars().take(80).collect();
                    }
                }
            }
            if title.is_empty() {
                return None; // empty sessions (opened, never used) stay out of the list
            }
            Some(SessionInfo {
                path: e.path().to_string_lossy().into_owned(),
                modified,
                title,
            })
        })
        .collect();
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared = Shared::default();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(shared.clone())
        .invoke_handler(tauri::generate_handler![
            pi_send,
            sidecar_status,
            sidecar_restart,
            sage_cli,
            list_sessions,
            delete_session,
            open_pi_terminal,
            read_study_pdf,
            source_reader::source_reader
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
