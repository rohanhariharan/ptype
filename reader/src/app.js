import { createEditor } from "./editor.js";

const api = window.reader;
const $ = (id) => document.getElementById(id);

const nameEl = $("name");
const dot = $("dirty");
const empty = $("empty");
const mount = $("mount");
const sourceBtn = $("source");
const themeBtn = $("theme");

const state = {
  path: null,
  saved: "",
  text: "",
  dirty: false,
  source: false,
  zoom: Number(localStorage.getItem("reader.zoom") || 1),
};

/* ------------------------------------------------------------------ util -- */

const baseName = (p) => p.split(/[\\/]/).pop();
const dirName = (p) => p.replace(/[\\/][^\\/]*$/, "");

function applyZoom() {
  document.body.style.setProperty("--zoom", String(state.zoom));
  localStorage.setItem("reader.zoom", String(state.zoom));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("reader.theme", theme);
}

function paint() {
  const hasDoc = state.path !== null || state.text.length > 0;
  empty.hidden = hasDoc;
  mount.hidden = !hasDoc;
  nameEl.textContent = state.path ? baseName(state.path) : hasDoc ? "Untitled" : "Reader";
  document.title = nameEl.textContent;
  dot.classList.toggle("on", state.dirty);
}

/* ----------------------------------------------------------------- editor -- */

const editor = createEditor({
  parent: mount,
  doc: "",
  onDoc(text) {
    state.text = text;
    state.dirty = text !== state.saved;
    dot.classList.toggle("on", state.dirty);
    scheduleSave();
  },
  onSave(forceAs) {
    save(forceAs);
  },
});

/* ------------------------------------------------------------------ save -- */

let saveTimer = 0;
function scheduleSave() {
  if (!state.path) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(false), 900);
}

window.__cm = editor;

async function save(forcePicker = false) {
  if (!state.path || forcePicker) {
    const chosen = await api.saveAs(state.text, state.path ? baseName(state.path) : "untitled.md");
    if (!chosen) return;
    state.path = chosen;
    remember(state.path);
  } else {
    await api.save(state.path, state.text);
  }
  state.saved = state.text;
  state.dirty = false;
  paint();
}

/* --------------------------------------------------------------- recents -- */

function recent() {
  try {
    return JSON.parse(localStorage.getItem("reader.recent") || "[]");
  } catch {
    return [];
  }
}

function remember(p) {
  const list = [p, ...recent().filter((x) => x !== p)].slice(0, 8);
  localStorage.setItem("reader.recent", JSON.stringify(list));
}

function paintRecents() {
  const ul = $("recent");
  ul.innerHTML = "";
  for (const p of recent()) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    const left = document.createElement("span");
    const right = document.createElement("span");
    left.textContent = baseName(p);
    right.textContent = dirName(p).replace(/^.*\//, "…/");
    btn.append(left, right);
    btn.addEventListener("click", () => open(p));
    li.appendChild(btn);
    ul.appendChild(li);
  }
}

/* ------------------------------------------------------------------ open -- */

function load(path, text) {
  state.path = path;
  state.text = text;
  state.saved = text;
  state.dirty = false;
  editor.set(text);
  paint();
}

async function open(p) {
  try {
    const { path, text } = await api.read(p);
    remember(path);
    paintRecents();
    load(path, text);
  } catch (err) {
    console.error(err);
  }
}

/* ---------------------------------------------------------------- wiring -- */

sourceBtn.addEventListener("click", () => {
  state.source = !state.source;
  editor.sourceMode(state.source);
  sourceBtn.classList.toggle("on", state.source);
  sourceBtn.textContent = state.source ? "Reading" : "Source";
});

themeBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

document.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!mod) return;
  if (e.key.toLowerCase() === "e") {
    e.preventDefault();
    sourceBtn.click();
  }
});

/* drag and drop */

["dragenter", "dragover"].forEach((ev) =>
  document.addEventListener(ev, (e) => {
    e.preventDefault();
    document.body.style.opacity = "0.94";
  }),
);

["dragleave", "dragend"].forEach((ev) =>
  document.addEventListener(ev, () => {
    document.body.style.opacity = "1";
  }),
);

document.addEventListener("drop", async (e) => {
  e.preventDefault();
  document.body.style.opacity = "1";
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  const path = api.pathForFile ? api.pathForFile(file) : null;
  if (path) return void open(path);
  load(null, await file.text());
});

/* menu events from the main process */

api.onOpened(({ path, text }) => {
  remember(path);
  paintRecents();
  load(path, text);
});

api.onMenu("save", () => save(false));
api.onMenu("save-as", () => save(true));
api.onMenu("toggle-mode", () => sourceBtn.click());
api.onMenu("toggle-theme", () => themeBtn.click());
api.onMenu("zoom", (dir) => {
  state.zoom = Math.min(1.6, Math.max(0.8, +(state.zoom + dir * 0.1).toFixed(2)));
  applyZoom();
});

/* ------------------------------------------------------------------ boot -- */

(async function boot() {
  const saved = localStorage.getItem("reader.theme");
  applyTheme(saved || (await api.theme()));
  applyZoom();
  paintRecents();
  paint();
})();
