use std::env;
use std::fs::OpenOptions;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::Manager;

/// The engine watchdog runs for the life of the app. It only exits when the
/// app is quitting, so a crashed sidecar cannot leave Talk with "Load failed".
static SUPERVISE: AtomicBool = AtomicBool::new(true);

/// Holds the engine child process we spawned (if any) so quitting the app
/// doesn't leave an orphaned `node` running.
struct Sidecar(Mutex<Option<Child>>);

/// True if something is already listening on host:port.
fn port_open(addr: &str) -> bool {
    // `localhost` resolves to ::1 before 127.0.0.1 on macOS while the engine
    // binds IPv4 only, so every address has to be tried. Checking just the
    // first one made the watchdog think the engine was dead every five
    // seconds and respawn it forever.
    if let Ok(addrs) = addr.to_socket_addrs() {
        for a in addrs {
            if TcpStream::connect_timeout(&a, Duration::from_millis(400)).is_ok() {
                return true;
            }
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

/// The bundled engine binary (Tauri `externalBin`). It is a self-contained
/// Node runtime with the server compiled in, so the user needs no Node install.
/// Falls back to a `node server.mjs` dev launch if the binary isn't there.
fn find_engine(_app: &tauri::AppHandle) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = env::current_exe() {
        if let Some(d) = exe.parent() {
            dirs.push(d.to_path_buf()); // bundled: Contents/MacOS/
        }
    }
    dirs.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("binaries")); // dev

    let wants = exe_names("ptype-engine");
    for dir in dirs {
        for name in &wants {
            let p = dir.join(name);
            if p.exists() {
                return Some(p);
            }
        }
        // target-triple suffixed builds (ptype-engine-<triple>)
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                if e.file_name().to_string_lossy().starts_with("ptype-engine") {
                    return Some(e.path());
                }
            }
        }
    }
    None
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

/// Take ownership of a freshly spawned engine, reaping the one it replaces.
/// Dropping a `Child` without `wait()` leaves a zombie behind; the old
/// watchdog did that every five seconds and eventually exhausted the
/// process table.
fn adopt(app: &tauri::AppHandle, child: Child) {
    let sidecar = app.state::<Sidecar>();
    let mut slot = sidecar.0.lock().unwrap();
    if let Some(mut old) = slot.take() {
        let _ = old.kill();
        let _ = old.wait();
    }
    *slot = Some(child);
}

/// Start the bundled engine if nothing is already listening on its port.
/// Returns true when this app now owns a child process.
fn start_engine(app: &tauri::AppHandle) -> bool {
    let log = |m: &str| {
        let _ = m;
        #[cfg(debug_assertions)]
        println!("ptype · {m}");
    };

    if port_open("localhost:8787") {
        log("engine already running on :8787");
        return false;
    }

    let dir = data_dir();
    let log_file = || {
        OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join("engine.log"))
            .ok()
    };

    // Preferred: the bundled engine binary — runs with no Node.js installed.
    if let Some(engine) = find_engine(app) {
        let mut c = Command::new(&engine);
        c.stdin(Stdio::null()).stdout(Stdio::null());
        if let Some(file) = log_file() {
            c.stderr(Stdio::from(file));
        } else {
            c.stderr(Stdio::null());
        }
        c.current_dir(&dir)
            .env("PORT", "8787")
            .env("PTYPE_DB", dir.join("ptype.db"));
        match c.spawn() {
            Ok(child) => {
                log(&format!("started engine binary (pid {}) → :8787", child.id()));
                adopt(app, child);
                return true;
            }
            Err(e) => log(&format!("engine binary failed to start ({e}); trying node")),
        }
    }

    // Dev fallback: node + the script resource.
    let Some(engine) = engine_path(app) else {
        log("engine missing");
        return false;
    };
    let Some(node) = which("node", &[]) else {
        log("no engine binary and no node — cannot start the engine");
        return false;
    };
    let mut c = Command::new(node);
    c.arg(&engine).stdin(Stdio::null()).stdout(Stdio::null());
    if let Some(file) = log_file() {
        c.stderr(Stdio::from(file));
    } else {
        c.stderr(Stdio::null());
    }
    c.current_dir(&dir)
        .env("PORT", "8787")
        .env("PTYPE_DB", dir.join("ptype.db"));
    match c.spawn() {
        Ok(child) => {
            log(&format!("started engine (pid {}) → :8787", child.id()));
            adopt(app, child);
            true
        }
        Err(e) => {
            log(&format!("could not start engine: {e}"));
            false
        }
    }
}

/// Bring up Ollama (optional) and the ptype engine if they aren't already running.
fn start_services(app: &tauri::AppHandle) {
    let log = |m: &str| {
        let _ = m;
        #[cfg(debug_assertions)]
        println!("ptype · {m}");
    };

    // Ollama is optional: if it's installed, start it as a convenience, but a
    // hosted provider (OpenAI / Anthropic) needs nothing local at all.
    if port_open("localhost:11434") {
        log("ollama already running");
    } else if let Some(ollama) = find_ollama() {
        let mut c = quiet(Command::new(ollama));
        c.arg("serve");
        if let Ok(child) = c.spawn() {
            log(&format!("started ollama (pid {})", child.id()));
        }
    } else {
        log("no local model server — pick a provider in the console if needed");
    }

    start_engine(app);
}


/// The macOS menu bar, with Settings where people expect it: Typecode ▸
/// Settings…, ⌘,. Tauri's default menu is kept and one item is inserted into
/// the application submenu, which also keeps Edit/Window key equivalents.
#[cfg(target_os = "macos")]
fn install_menu(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::Emitter;

    let menu = Menu::default(app)?;
    let settings = MenuItem::with_id(app, "tp-settings", "Settings…", true, Some("CmdOrCtrl+,"))?;
    if let Some(first) = menu.items()?.into_iter().next() {
        if let Some(sub) = first.as_submenu() {
            // After "About", before the separator that leads to Services.
            sub.insert(&PredefinedMenuItem::separator(app)?, 1)?;
            sub.insert(&settings, 2)?;
        }
    }
    app.set_menu(menu)?;

    let handle = app.clone();
    app.on_menu_event(move |_app, event| {
        if event.id().0.as_str() == "tp-settings" {
            let _ = handle.emit("typecode://settings", ());
        }
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .manage(Sidecar(Mutex::new(None)))
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            #[cfg(target_os = "macos")]
            if let Err(err) = install_menu(&app.handle().clone()) {
                eprintln!("ptype · menu bar unavailable: {err}");
            }

            let handle = app.handle().clone();
            std::thread::spawn(move || start_services(&handle));

            // A dead engine used to leave the whole console showing "Load
            // failed" until the app was restarted. Recover it in the background.
            let watch = app.handle().clone();
            std::thread::spawn(move || {
                let mut last_attempt: Option<std::time::Instant> = None;
                while SUPERVISE.load(Ordering::Relaxed) {
                    std::thread::sleep(Duration::from_secs(5));
                    if !SUPERVISE.load(Ordering::Relaxed) {
                        break;
                    }
                    if port_open("localhost:8787") {
                        last_attempt = None;
                        continue;
                    }
                    // Backoff: a spawn that keeps failing must not become a
                    // five-second storm of processes and log lines.
                    let due = last_attempt
                        .map(|t| t.elapsed() >= Duration::from_secs(60))
                        .unwrap_or(true);
                    if due {
                        last_attempt = Some(std::time::Instant::now());
                        let _ = start_engine(&watch);
                    }
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| match event {
        // Closing the window leaves the process alive on macOS. Without this,
        // clicking the dock icon did nothing and the app sat there windowless —
        // the chat was still running, just invisible.
        tauri::RunEvent::Reopen { .. } => {
            if let Some(window) = app_handle.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            } else if let Ok(window) = tauri::WebviewWindowBuilder::new(
                app_handle,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("Typecode")
            .inner_size(1280.0, 860.0)
            .min_inner_size(880.0, 620.0)
            .build()
            {
                let _ = window.set_focus();
            }
        }
        // Only stop the engine if we started it ourselves.
        tauri::RunEvent::Exit => {
            SUPERVISE.store(false, Ordering::Relaxed);
            if let Some(mut child) = app_handle.state::<Sidecar>().0.lock().unwrap().take() {
                let _ = child.kill();
            }
        }
        _ => {}
    });
}
