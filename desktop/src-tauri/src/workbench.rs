// Workbench filesystem + editor surface.
//
// Extracted from the Typecode app when Workbench moved to its own app. This file
// is intentionally not compiled by the Typecode Tauri crate; use it as the base
// for the separate Workbench build.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

fn home() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

// ---------------------------------------------------------------- workbench --
// A deliberately small filesystem surface for the Workbench pane. Everything is
// confined to the user's home directory; writes refuse the obvious secret
// stores. This mirrors the engine's server/files.ts rules.

const WB_MAX_READ: u64 = 2_000_000;
const WB_MAX_WRITE: usize = 4_000_000;
const WB_SKIP: &[&str] = &[
    ".git",
    ".DS_Store",
    ".ssh",
    ".gnupg",
    ".aws",
    ".password-store",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".cache",
    ".turbo",
    ".venv",
    "venv",
    "__pycache__",
    "Library",
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WbEntry {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
    modified: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WbListing {
    path: String,
    entries: Vec<WbEntry>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WbFile {
    path: String,
    text: String,
    size: u64,
    modified: u64,
}

fn real_home() -> PathBuf {
    fs::canonicalize(home()).unwrap_or_else(|_| home())
}

fn wb_root() -> String {
    if let Some(root) = env::var_os("PTYPE_WORKBENCH_ROOT").map(PathBuf::from) {
        if root.is_dir() {
            return root.to_string_lossy().into_owned();
        }
    }
    let dot = home().join("dot");
    if dot.is_dir() {
        return dot.to_string_lossy().into_owned();
    }
    home().to_string_lossy().into_owned()
}

fn expand_path(input: &str) -> PathBuf {
    let raw = input.trim();
    if raw.is_empty() || raw == "~" {
        return home();
    }
    if let Some(rest) = raw.strip_prefix("~/") {
        return home().join(rest);
    }
    let p = PathBuf::from(raw);
    if p.is_absolute() { p } else { home().join(p) }
}

fn resolve_path(input: &str) -> Result<PathBuf, String> {
    let path = expand_path(input);
    let real = fs::canonicalize(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    if !real.starts_with(real_home()) {
        return Err("path is outside the home directory".into());
    }
    Ok(real)
}

fn wb_denied(path: &Path) -> bool {
    let rel = path.strip_prefix(real_home()).unwrap_or(path);
    let rel = rel.to_string_lossy().replace('\\', "/");
    let denied = [
        ".ssh",
        ".gnupg",
        ".aws",
        ".password-store",
        "Library/Keychains",
    ];
    denied.iter().any(|d| rel == *d || rel.starts_with(&format!("{d}/")))
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn wb_entry(path: PathBuf, name: String, meta: &fs::Metadata) -> WbEntry {
    WbEntry {
        name,
        path: path.to_string_lossy().into_owned(),
        is_dir: meta.is_dir(),
        size: if meta.is_file() { meta.len() } else { 0 },
        modified: modified_ms(meta),
    }
}

#[tauri::command]
fn workbench_root() -> String {
    wb_root()
}

#[tauri::command]
fn workbench_list(path: String) -> Result<WbListing, String> {
    let dir = resolve_path(&path)?;
    if !dir.is_dir() {
        return Err(format!("not a directory: {}", dir.display()));
    }

    let mut entries = Vec::new();
    let read = fs::read_dir(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if WB_SKIP.contains(&name.as_str()) {
            continue;
        }
        let real = match fs::canonicalize(item.path()) {
            Ok(p) if p.starts_with(real_home()) => p,
            _ => continue,
        };
        let meta = match fs::metadata(&real) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if !meta.is_dir() && !meta.is_file() {
            continue;
        }
        // Use the resolved path so expanding a symlinked folder is consistent
        // with the listing key the frontend stores.
        entries.push(wb_entry(real, name, &meta));
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(WbListing {
        path: dir.to_string_lossy().into_owned(),
        entries,
    })
}

fn search_dir(
    dir: &Path,
    query: &str,
    out: &mut Vec<WbEntry>,
    depth: usize,
    budget: &mut usize,
) {
    if depth > 12 || out.len() >= 100 || *budget == 0 {
        return;
    }
    let read = match fs::read_dir(dir) {
        Ok(read) => read,
        Err(_) => return,
    };
    for item in read.flatten() {
        if out.len() >= 100 || *budget == 0 {
            break;
        }
        *budget -= 1;
        let name = item.file_name().to_string_lossy().into_owned();
        if WB_SKIP.contains(&name.as_str()) {
            continue;
        }
        let path = item.path();
        let meta = match fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            search_dir(&path, query, out, depth + 1, budget);
        } else if meta.is_file() && name.to_lowercase().contains(query) {
            out.push(wb_entry(path, name, &meta));
        }
    }
}

#[tauri::command]
fn workbench_search(path: String, query: String) -> Result<Vec<WbEntry>, String> {
    let root = resolve_path(&path)?;
    if !root.is_dir() {
        return Err(format!("not a directory: {}", root.display()));
    }
    let query = query.trim().to_lowercase();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    let mut budget = 12_000usize;
    search_dir(&root, &query, &mut out, 0, &mut budget);
    out.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then_with(|| a.path.cmp(&b.path))
    });
    out.truncate(100);
    Ok(out)
}

#[tauri::command]
fn workbench_read(path: String) -> Result<WbFile, String> {
    let file = resolve_path(&path)?;
    let meta = fs::metadata(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    if !meta.is_file() {
        return Err(format!("not a file: {}", file.display()));
    }
    if meta.len() > WB_MAX_READ {
        return Err(format!(
            "file is too large to edit ({} MB)",
            meta.len() / 1_000_000
        ));
    }
    let text = fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    Ok(WbFile {
        path: file.to_string_lossy().into_owned(),
        text,
        size: meta.len(),
        modified: modified_ms(&meta),
    })
}

#[tauri::command]
fn workbench_write(path: String, text: String) -> Result<WbFile, String> {
    let file = resolve_path(&path)?;
    if wb_denied(&file) {
        return Err("writes to this location are blocked".into());
    }
    if text.len() > WB_MAX_WRITE {
        return Err("file is too large to save".into());
    }
    fs::write(&file, text.as_bytes()).map_err(|e| format!("{}: {e}", file.display()))?;
    let meta = fs::metadata(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    Ok(WbFile {
        path: file.to_string_lossy().into_owned(),
        text,
        size: meta.len(),
        modified: modified_ms(&meta),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn workbench_file_surface() {
        let root = home().join(format!(".typecode-wb-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("nested")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::write(root.join("a.txt"), "hello").unwrap();
        fs::write(root.join("nested/b.ts"), "const x = 1;\n").unwrap();

        let listing = workbench_list(root.to_string_lossy().into_owned()).unwrap();
        assert!(listing
            .entries
            .iter()
            .any(|e| e.name == "a.txt" && !e.is_dir));
        assert!(listing
            .entries
            .iter()
            .any(|e| e.name == "nested" && e.is_dir));
        assert!(!listing.entries.iter().any(|e| e.name == ".git"));

        let file_path = root.join("a.txt").to_string_lossy().into_owned();
        let file = workbench_read(file_path.clone()).unwrap();
        assert_eq!(file.text, "hello");

        let saved = workbench_write(file_path.clone(), "changed\n".into()).unwrap();
        assert_eq!(saved.text, "changed\n");
        assert_eq!(fs::read_to_string(&file_path).unwrap(), "changed\n");

        let hits = workbench_search(
            root.to_string_lossy().into_owned(),
            "b.ts".into(),
        )
        .unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].path.ends_with("nested/b.ts"));

        assert!(wb_denied(&real_home().join(".ssh/id_ed25519")));
        assert!(workbench_read("/etc/hosts".into()).is_err());

        fs::remove_dir_all(&root).unwrap();
    }
}
