use std::env;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use tauri::Manager;

/// Holds the engine child process we spawned (if any) so quitting the app
/// doesn't leave an orphaned `node` running.
struct Sidecar(Mutex<Option<Child>>);

/// True if something is already listening on host:port.
fn port_open(addr: &str) -> bool {
    if let Ok(mut addrs) = addr.to_socket_addrs() {
        if let Some(a) = addrs.next() {
            return TcpStream::connect_timeout(&a, Duration::from_millis(400)).is_ok();
        }
    }
    false
}

fn home() -> PathBuf {
    env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn path_dirs() -> Vec<PathBuf> {
    env::var_os("PATH")
        .map(|p| env::split_paths(&p).collect())
        .unwrap_or_default()
}

/// Candidate file names for an executable (Windows needs `.exe`).
fn exe_names(name: &str) -> Vec<String> {
    if cfg!(windows) {
        vec![format!("{name}.exe"), name.to_string()]
    } else {
        vec![name.to_string()]
    }
}

/// Find an executable by name: env override, then PATH, then extra locations.
fn which(name: &str, extra: &[PathBuf]) -> Option<PathBuf> {
    if let Ok(p) = env::var(format!("PTYPE_{}", name.to_uppercase())) {
        let pb = PathBuf::from(p);
        if pb.exists() {
            return Some(pb);
        }
    }
    let exts = exe_names(name);
    for dir in path_dirs() {
        for e in &exts {
            let cand = dir.join(e);
            if cand.exists() {
                return Some(cand);
            }
        }
    }
    for cand in extra {
        if cand.exists() {
            return Some(cand.clone());
        }
    }
    None
}

/// Scan a directory for `*/bin/<name>` (nvm / fnm on Unix).
fn scan_versions(base: PathBuf, name: &str) -> Option<PathBuf> {
    let mut hit: Option<PathBuf> = None;
    if let Ok(rd) = std::fs::read_dir(&base) {
        for e in rd.flatten() {
            let cand = e.path().join("bin").join(name);
            if cand.exists() {
                hit = Some(cand);
            }
        }
    }
    hit
}

fn find_node() -> Option<PathBuf> {
    let h = home();
    let mut extra: Vec<PathBuf> = vec![
        PathBuf::from("/opt/homebrew/bin/node"),
        PathBuf::from("/usr/local/bin/node"),
        PathBuf::from("/usr/bin/node"),
    ];

    if cfg!(windows) {
        if let Some(pf) = env::var_os("ProgramFiles") {
            extra.push(PathBuf::from(&pf).join("nodejs").join("node.exe"));
        }
        if let Some(pf) = env::var_os("ProgramFiles(x86)") {
            extra.push(PathBuf::from(&pf).join("nodejs").join("node.exe"));
        }
        if let Some(ad) = env::var_os("APPDATA") {
            extra.push(PathBuf::from(&ad).join("nvm").join("node.exe"));
            extra.push(PathBuf::from(&ad).join("npm").join("node.exe"));
        }
        if let Some(lad) = env::var_os("LOCALAPPDATA") {
            extra.push(PathBuf::from(&lad).join("Programs").join("nodejs").join("node.exe"));
        }
    } else {
        extra.push(h.join(".volta/bin/node"));
        if let Some(p) = scan_versions(h.join(".nvm/versions/node"), "node") {
            extra.push(p);
        }
        if let Some(p) = scan_versions(h.join(".local/state/fnm_multishells"), "node") {
            extra.push(p);
        }
    }

    which("node", &extra)
}

fn find_ollama() -> Option<PathBuf> {
    let mut extra = vec![
        PathBuf::from("/opt/homebrew/bin/ollama"),
        PathBuf::from("/usr/local/bin/ollama"),
        home().join(".ollama/bin/ollama"),
    ];
    if cfg!(windows) {
        if let Some(lad) = env::var_os("LOCALAPPDATA") {
            extra.push(PathBuf::from(lad).join("Programs").join("Ollama").join("ollama.exe"));
        }
    }
    which("ollama", &extra)
}

/// The engine .mjs: bundled resource first, then the dev copy next to the crate.
fn engine_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    if let Ok(dir) = app.path().resource_dir() {
        for rel in ["resources/server.mjs", "server.mjs"] {
            let p = dir.join(rel);
            if p.exists() {
                return Some(p);
            }
        }
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join("server.mjs");
    if dev.exists() {
        return Some(dev);
    }
    None
}

/// The persistent data dir for the ledger (mirrors the console's ~/ptype).
fn data_dir() -> PathBuf {
    let dir = home().join("ptype");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn quiet(mut cmd: Command) -> Command {
    cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    cmd
}

/// Bring up Ollama and the ptype engine if they aren't already running.
fn start_services(app: &tauri::AppHandle) {
    let log = |m: &str| {
        let _ = m;
        #[cfg(debug_assertions)]
        println!("ptype · {m}");
    };

    if port_open("localhost:11434") {
        log("ollama already running");
    } else if let Some(ollama) = find_ollama() {
        let mut c = quiet(Command::new(ollama));
        c.arg("serve");
        if let Ok(child) = c.spawn() {
            log(&format!("started ollama (pid {})", child.id()));
        }
    } else {
        log("ollama not found — chat/agent offline until installed");
    }

    if port_open("localhost:8787") {
        log("engine already running on :8787 (not ours; left running on quit)");
        return;
    }

    let Some(engine) = engine_path(app) else {
        log("engine bundle missing");
        return;
    };
    let Some(node) = find_node() else {
        log("node not found — install Node.js 20+ to run the engine");
        return;
    };

    let dir = data_dir();
    let mut c = quiet(Command::new(node));
    c.arg(&engine)
        .current_dir(&dir)
        .env("PORT", "8787")
        .env("PTYPE_DB", dir.join("ptype.db"));
    match c.spawn() {
        Ok(child) => {
            log(&format!("started engine (pid {}) → :8787", child.id()));
            *app.state::<Sidecar>().0.lock().unwrap() = Some(child);
        }
        Err(e) => log(&format!("could not start engine: {e}")),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(Sidecar(Mutex::new(None)))
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let handle = app.handle().clone();
            std::thread::spawn(move || start_services(&handle));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        // Only stop the engine if we started it ourselves.
        if let tauri::RunEvent::Exit = event {
            if let Some(mut child) = app_handle.state::<Sidecar>().0.lock().unwrap().take() {
                let _ = child.kill();
            }
        }
    });
}
