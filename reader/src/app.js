import { marked } from "marked";
import { createChat } from "./chat.js";
import { createEditor, setBaseDir } from "./editor.js";
import { mountContextMenu } from "./menu.js";

const api = window.reader;
const $ = (id) => document.getElementById(id);

const crumbsEl = $("crumbs");
const listToggle = $("listToggle");
const listIcon = $("listIcon");
const listLabelEl = $("listLabel");
const listUl = $("recents");
const openBtn = $("openBtn");
const sourceBtn = $("sourceBtn");
const themeBtn = $("themeBtn");
const dot = $("dirty");
const empty = $("empty");
const mount = $("mount");
const mainEl = document.querySelector(".main");
const stageEl = $("stage");
const chatEl = $("chat");
const chatBtn = $("chatBtn");
const newChatBtn = $("newChat");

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
const isNotebook = (p) => !!p && /\.ipynb$/i.test(p);

function notebookToMarkdown(raw) {
  const nb = JSON.parse(raw);
  const cells = Array.isArray(nb.cells) ? nb.cells : [];
  const lang = nb?.metadata?.kernelspec?.language || nb?.metadata?.language_info?.name || "python";
  const join = (value) => (Array.isArray(value) ? value.join("") : value || "");
  const blocks = [];

  for (const cell of cells) {
    const source = join(cell.source).replace(/\s+$/, "");

    if (cell.cell_type === "markdown") {
      if (source) blocks.push(source);
      continue;
    }

    if (cell.cell_type === "code") {
      if (source) blocks.push("```" + lang + "\n" + source + "\n```");

      const out = [];
      for (const item of cell.outputs ?? []) {
        if (item.text) out.push(join(item.text).replace(/\s+$/, ""));
        else if (item.data) {
          const data = item.data;
          if (data["text/plain"]) out.push(join(data["text/plain"]).replace(/\s+$/, ""));
          else if (data["text/markdown"]) out.push(join(data["text/markdown"]).replace(/\s+$/, ""));
          else if (data["image/png"]) out.push("[image output]");
        } else if (item.ename) {
          out.push(`${item.ename}: ${item.evalue || ""}`.trim());
        }
      }

      const text = out.filter(Boolean).join("\n\n");
      if (text) {
        // outputs as a quote: visually distinct from the code that produced them
        blocks.push(
          text
            .split("\n")
            .map((line) => (line.trim() ? `> ${line}` : ">"))
            .join("\n"),
        );
      }
      continue;
    }

    if (cell.cell_type === "raw" && source) blocks.push(source);
  }

  return blocks.join("\n\n");
}
const dirName = (p) => p.replace(/[\\/][^\\/]*$/, "");

function applyZoom() {
  document.body.style.setProperty("--zoom", String(state.zoom));
  localStorage.setItem("reader.zoom", String(state.zoom));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("reader.theme", theme);
  syncMenu();
}

function attachedFolders() {
  try {
    return JSON.parse(localStorage.getItem("reader.folders") || "[]");
  } catch {
    return [];
  }
}

function syncMenu(extra = {}) {
  if (!api.menuState) return;
  api.menuState({
    theme: document.documentElement.dataset.theme || "light",
    model: localStorage.getItem("reader.model") || "",
    models: state.models || [],
    folders: attachedFolders(),
    ...extra,
  });
}

function crumbs(path) {
  crumbsEl.innerHTML = "";

  const span = (cls, text) => {
    const el = document.createElement("span");
    el.className = cls;
    el.textContent = text;
    return el;
  };

  if (!path) {
    const label = state.text.length ? "Untitled" : "foreword";
    crumbsEl.appendChild(span("crumb crumb-name", label));
    return;
  }

  const abs = path.split("/").filter(Boolean);
  const segs = abs.map((name, i) => ({
    name,
    dir: "/" + abs.slice(0, i + 1).join("/") + "/",
  }));

  // ~/ for the home folder
  if (segs.length > 1 && segs[0].name === "Users") {
    segs.splice(0, 2, { name: "~", dir: segs[1].dir });
  }

  const shown = segs.length > 4 ? [segs[0], { gap: true }, segs[segs.length - 2], segs[segs.length - 1]] : segs;

  shown.forEach((seg, i) => {
    if (i) crumbsEl.appendChild(span("crumb-sep", "/"));

    if (seg.gap) {
      crumbsEl.appendChild(span("crumb", "…"));
      return;
    }

    const last = i === shown.length - 1;
    if (last) {
      crumbsEl.appendChild(span("crumb crumb-name", seg.name));
      return;
    }

    const btn = document.createElement("button");
    btn.className = "crumb";
    btn.type = "button";
    btn.textContent = seg.name;
    btn.title = seg.dir;
    btn.addEventListener("click", () => api.reveal(seg.dir));
    crumbsEl.appendChild(btn);
  });
}

function paint() {
  if (view === "chat") {
    document.title = "Ask";
    return;
  }

  const hasDoc = state.path !== null || state.text.length > 0;
  empty.hidden = hasDoc;
  mount.hidden = !hasDoc;
  crumbs(state.path);
  paintRecents();
  requestAnimationFrame(paintScrollbar);
  document.title = state.path ? baseName(state.path) : hasDoc ? "Untitled" : "foreword";
  dot.classList.toggle("on", state.dirty);
}

/* ------------------------------------------------------------------ chat -- */

let view = "doc";

const chat = createChat({
  api,
  getModel: () => localStorage.getItem("reader.model") || "",
});

function setView(next) {
  view = next;
  const isChat = next === "chat";

  chatEl.hidden = !isChat;
  stageEl.hidden = isChat;
  chatBtn.classList.toggle("on", isChat);
  mainEl.classList.toggle("is-chat", isChat);
  newChatBtn.hidden = !isChat;

  if (isChat) {
    crumbsEl.innerHTML = '<span class="crumb crumb-name">Ask</span>';
    document.title = "Ask";
    empty.hidden = true;
    mount.hidden = true;
    chat.focus();
    return;
  }

  paint();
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
  if (!state.path || state.readonly) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(false), 10000);
}

mountContextMenu(editor.view, { getPath: () => state.path, save: () => save(false) });

/* a drawn scrollbar, since macOS overlay bars ignore ::-webkit-scrollbar */

const bar = $("scrollbar");
const thumb = $("scrollthumb");
const scroller = editor.view.scrollDOM;

function paintScrollbar() {
  const { scrollHeight, clientHeight, scrollTop } = scroller;
  if (scrollHeight <= clientHeight + 4) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  const track = bar.clientHeight;
  const height = Math.max(28, Math.round((clientHeight / scrollHeight) * track));
  const max = scrollHeight - clientHeight;
  const top = Math.round((scrollTop / max) * (track - height));
  thumb.style.height = `${height}px`;
  thumb.style.top = `${top}px`;
}

scroller.addEventListener("scroll", paintScrollbar, { passive: true });
window.addEventListener("resize", paintScrollbar);

let drag = null;
thumb.addEventListener("pointerdown", (event) => {
  drag = { y: event.clientY, top: scroller.scrollTop };
  thumb.setPointerCapture(event.pointerId);
  event.preventDefault();
});
thumb.addEventListener("pointermove", (event) => {
  if (!drag) return;
  const track = bar.clientHeight;
  const height = thumb.offsetHeight;
  const max = scroller.scrollHeight - scroller.clientHeight;
  const delta = ((event.clientY - drag.y) / Math.max(1, track - height)) * max;
  scroller.scrollTop = drag.top + delta;
});
thumb.addEventListener("pointerup", () => {
  drag = null;
});

new ResizeObserver(paintScrollbar).observe(scroller);
requestAnimationFrame(paintScrollbar);

let scrollTimer = 0;
editor.view.scrollDOM.addEventListener(
  "scroll",
  () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(savePos, 400);
  },
  { passive: true },
);

window.addEventListener("beforeunload", savePos);

window.__cm = editor;

async function save(forcePicker = false) {
  if (state.readonly) return;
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

let libraryToken = 0;

const ICON_BOOK = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.4c-1-.9-2.3-1.3-3.9-1.3H2.2v9.5h1.9c1.6 0 2.9.4 3.9 1.3"/><path d="M8 3.4c1-.9 2.3-1.3 3.9-1.3h1.9v9.5h-1.9c-1.6 0-2.9.4-3.9 1.3"/><path d="M8 3.4v9.5"/></svg>';
const ICON_CLOCK = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.9"/><path d="M8 4.6V8l2.4 1.5"/></svg>';

function setListHead(kind) {
  listLabelEl.textContent = kind;
  listIcon.innerHTML = kind === "Library" ? ICON_BOOK : ICON_CLOCK;
}

function applyListCollapsed(collapsed) {
  listUl.classList.toggle("collapsed", collapsed);
  listToggle.setAttribute("aria-expanded", String(!collapsed));
}

listToggle.addEventListener("click", () => {
  const collapsed = !listUl.classList.contains("collapsed");
  applyListCollapsed(collapsed);
  localStorage.setItem("reader.listCollapsed", collapsed ? "1" : "0");
});

async function paintLibrary() {
  const folders = attachedFolders();
  const ul = $("recents");

  if (!folders.length) {
    setListHead("Recent");
    return false;
  }

  const token = ++libraryToken;
  setListHead("Library");
  const files = (await api.libraryList(folders[0].path)) || [];
  if (token !== libraryToken) return true;
  ul.innerHTML = "";

  if (!files.length) {
    const li = document.createElement("li");
    const empty = document.createElement("p");
    empty.className = "side-empty";
    empty.textContent = "No markdown in this folder";
    li.appendChild(empty);
    ul.appendChild(li);
    return true;
  }

  for (const file of files) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = file.path;
    if (file.path === state.path) btn.className = "on";

    const name = document.createElement("span");
    name.className = "fname";
    name.textContent = file.name;

    const dir = document.createElement("span");
    dir.className = "fdir";
    dir.textContent = file.dir;

    btn.append(name, dir);
    btn.addEventListener("click", () => open(file.path));
    li.appendChild(btn);
    ul.appendChild(li);
  }
  return true;
}

async function paintRecents() {
  if (await paintLibrary()) return;

  const ul = $("recents");
  ul.innerHTML = "";

  const list = recent();
  if (!list.length) {
    const li = document.createElement("li");
    const p = document.createElement("p");
    p.className = "side-label";
    p.style.margin = "2px 0 0";
    p.style.padding = "0 9px";
    p.textContent = "No files yet";
    li.appendChild(p);
    ul.appendChild(li);
    return;
  }

  for (const path of list) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = path;
    if (path === state.path) btn.className = "on";

    const name = document.createElement("span");
    name.className = "fname";
    name.textContent = baseName(path);

    const dir = document.createElement("span");
    dir.className = "fdir";
    dir.textContent = dirName(path).replace(/^\/Users\/[^/]+/, "~").replace(/^\/private\//, "/");

    btn.append(name, dir);
    btn.addEventListener("click", () => open(path));
    li.appendChild(btn);
    ul.appendChild(li);
  }
}

/* ------------------------------------------------------------------ open -- */

function positions() {
  try {
    return JSON.parse(localStorage.getItem("reader.pos") || "{}");
  } catch {
    return {};
  }
}

function savePos() {
  if (!state.path) return;
  const all = positions();
  const sel = editor.view.state.selection.main;
  all[state.path] = {
    top: editor.view.scrollDOM.scrollTop,
    anchor: sel.anchor,
    head: sel.head,
  };
  localStorage.setItem("reader.pos", JSON.stringify(all));
}

function restorePos(path) {
  const pos = positions()[path];
  if (!pos) return;
  requestAnimationFrame(() => {
    editor.view.dispatch({ selection: { anchor: pos.anchor, head: pos.head } });
    editor.view.scrollDOM.scrollTop = pos.top;
  });
}

function load(path, text, keepScroll) {
  if (view !== "doc") setView("doc");
  if (state.path) savePos();
  // a diagram that was still generating when the app closed leaves a token
  text = text.replace(/^!\[[^\]]*\]\(pending-[^)]*\)\s*$\n?/gm, "");
  setBaseDir(path ? dirName(path) : "");
  state.path = path;
  state.readonly = isNotebook(path);

  let body = text;
  if (state.readonly) {
    try {
      body = notebookToMarkdown(text);
    } catch {
      body = text; // a broken notebook still opens, as plain text
    }
  }

  state.text = body;
  state.saved = body;
  state.dirty = false;
  editor.setEditable(!state.readonly);
  editor.set(body);
  api.watch(path);
  if (typeof keepScroll === "number") editor.view.scrollDOM.scrollTop = keepScroll;
  else restorePos(path);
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

/* --------------------------------------------------------------- welcome -- */

const welcome = $("welcome");
const welcomeDots = $("welcomeDots");
const welcomeCopy = $("welcomeCopy");


const step = { index: 0, models: null, model: localStorage.getItem("reader.model") || "" };

const svgIcon = (path, extra = "") =>
  `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${path}${extra}</svg>`;

const ICONS = {
  page: svgIcon('<path d="M4 1.8h5.2L12 4.6v9.6H4z"/><path d="M9.2 1.8v2.8H12"/><path d="M5.8 7.6h4.4M5.8 9.8h4.4M5.8 12h2.8"/>'),
  nodes: svgIcon('<rect x="1.6" y="2" width="4" height="3.4" rx="1"/><rect x="10.4" y="2" width="4" height="3.4" rx="1"/><rect x="6" y="10.6" width="4" height="3.4" rx="1"/><path d="M3.6 5.4v2.2h8.8V5.4M8 7.6v3"/>'),
  link: svgIcon('<path d="M6.4 9.6a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.9.9"/><path d="M9.6 6.4a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.9-.9"/>'),
  mac: svgIcon('<rect x="1.6" y="3" width="12.8" height="8" rx="1.4"/><path d="M5.4 13.4h5.2"/>'),
  chat: svgIcon('<path d="M2 3.4h12v7.2H8.4L5 13.4v-2.8H2z"/>'),
  mail: svgIcon('<rect x="1.6" y="3.4" width="12.8" height="9.2" rx="1.4"/><path d="M1.8 4.6 8 9l6.2-4.4"/>'),
  calendar: svgIcon('<rect x="2" y="3.2" width="12" height="10.4" rx="1.4"/><path d="M2 6.6h12M5.4 1.8v2.6M10.6 1.8v2.6"/>'),
  globe: svgIcon('<circle cx="8" cy="8" r="6"/><path d="M2.2 8h11.6"/><path d="M8 2a9.2 9.2 0 0 1 0 12 9.2 9.2 0 0 1 0-12Z"/>'),
};

const STEPS = [
  {
    art: "page",
    title: "A reader that explains what it reads.",
    body: "Open markdown, notebooks, or a whole folder of notes. A local model answers from what is on this machine — no account, no upload.",
    primary: "Get started",
    next: () => { step.index = 1; paintWelcome(); },
  },
  {
    art: "nodes",
    title: "Choose the model.",
    body: "The model is the only thing that has to be set up. Everything else is optional.",
    primary: "Continue",
    next: () => { step.index = 2; paintWelcome(); },
  },
  {
    art: "link",
    title: "Attach connectors.",
    body: "Nothing is on by default. Each connector is separate, and each can be removed later.",
    primary: "Start reading",
    next: () => closeWelcome(),
  },
];

function paintDots() {
  welcomeDots.innerHTML = "";
  for (let i = 0; i < STEPS.length; i++) {
    const dot = document.createElement("i");
    if (i === step.index) dot.className = "on";
    welcomeDots.appendChild(dot);
  }
}

function connectorRow({ icon, name, desc, state, onClick, disabled }) {
  const row = document.createElement(onClick ? "button" : "div");
  row.className = "row-item";
  if (onClick) row.type = "button";
  if (disabled) row.disabled = true;

  const box = document.createElement("span");
  box.className = "row-icon";
  box.innerHTML = icon;

  const meta = document.createElement("span");
  meta.className = "row-meta";
  meta.innerHTML = `<span class="row-name"></span><span class="row-desc"></span>`;
  meta.querySelector(".row-name").textContent = name;
  meta.querySelector(".row-desc").textContent = desc;

  const tag = document.createElement("span");
  tag.className = "row-state";
  tag.textContent = state;

  row.append(box, meta, tag);
  if (onClick) row.addEventListener("click", onClick);
  return row;
}

function paintModelStep(copy) {
  const list = document.createElement("div");
  list.className = "rows";
  copy.appendChild(list);

  const status = document.createElement("p");
  copy.appendChild(status);
  status.textContent = "Looking for Ollama…";

  const primary = copy.querySelector(".primary");
  primary.disabled = true;

  api.models().then((result) => {
    list.innerHTML = "";
    if (!result?.ok || !result.models.length) {
      status.textContent = "Ollama isn't answering on this machine. Install it, then reopen this screen — or continue and add a model later.";
      primary.disabled = false;
      primary.textContent = "Skip for now";
      return;
    }

    status.textContent = `Ollama is running · ${result.models.length} model${result.models.length === 1 ? "" : "s"} installed`;
    for (const name of result.models.slice(0, 6)) {
      const row = connectorRow({
        icon: ICONS.nodes,
        name,
        desc: /cloud/i.test(name) ? "Runs in the cloud" : "Runs on this machine",
        state: step.model === name ? "Chosen" : "",
        onClick: () => {
          step.model = name;
          localStorage.setItem("reader.model", name);
          paintWelcome();
        },
      });
      if (step.model === name) row.classList.add("on");
      list.appendChild(row);
    }

    primary.disabled = !step.model;
    primary.textContent = "Continue";
  });

  primary.addEventListener("click", () => {
    step.index = 2;
    paintWelcome();
  });

  const skip = document.createElement("button");
  skip.className = "quiet";
  skip.type = "button";
  skip.textContent = "Skip for now";
  skip.addEventListener("click", () => {
    step.index = 2;
    paintWelcome();
  });
  copy.appendChild(skip);
}

function paintConnectorStep(copy) {
  const list = document.createElement("div");
  list.className = "rows";

  const folders = JSON.parse(localStorage.getItem("reader.folders") || "[]");
  const attached = folders.length ? folders[0] : null;

  const macRow = connectorRow({
    icon: ICONS.mac,
    name: "This Mac",
    desc: attached
      ? `${attached.path.split("/").pop()} · ${attached.count} file${attached.count === 1 ? "" : "s"}`
      : "Notes, documents and markdown folders",
    state: attached ? "Attached" : "Attach",
    onClick: async () => {
      const picked = await api.pickFolder();
      if (!picked) return;
      const next = [picked, ...folders.filter((f) => f.path !== picked.path)];
      localStorage.setItem("reader.folders", JSON.stringify(next));
      syncMenu();
      paintWelcome();
    },
  });
  list.appendChild(macRow);

  list.appendChild(
    connectorRow({
      icon: ICONS.chat,
      name: "Messages",
      desc: "iMessage and SMS",
      state: "Needs access",
      disabled: true,
    }),
  );

  list.appendChild(
    connectorRow({ icon: ICONS.mail, name: "Mail", desc: "IMAP accounts", state: "Not yet", disabled: true }),
  );

  list.appendChild(
    connectorRow({
      icon: ICONS.calendar,
      name: "Calendar",
      desc: "ICS subscriptions",
      state: "Not yet",
      disabled: true,
    }),
  );

  list.appendChild(
    connectorRow({
      icon: ICONS.globe,
      name: "Web",
      desc: "Links open in the side panel",
      state: "Built in",
      disabled: true,
    }),
  );

  copy.appendChild(list);

  const primary = copy.querySelector(".primary");
  primary.disabled = false;
  primary.addEventListener("click", () => closeWelcome());
}

function paintWelcome() {
  const spec = STEPS[step.index];
  welcomeDots.hidden = false;
  paintDots();

  welcomeCopy.innerHTML = "";
  const title = document.createElement("h1");
  title.textContent = spec.title;
  const body = document.createElement("p");
  body.textContent = spec.body;
  const primary = document.createElement("button");
  primary.className = "primary";
  primary.type = "button";
  primary.textContent = spec.primary;
  primary.addEventListener("click", spec.next);

  welcomeCopy.append(title, body, primary);

  if (step.index === 1) paintModelStep(welcomeCopy);
  if (step.index === 2) paintConnectorStep(welcomeCopy);
}

function openWelcome() {
  welcome.hidden = false;
  step.index = 0;
  paintWelcome();
}

function closeWelcome() {
  welcome.hidden = true;
  localStorage.setItem("reader.onboarded", "1");
}

/* ---------------------------------------------------------------- drawer -- */

const drawer = $("drawer");
const drawerBody = $("drawerBody");

let drawerMode = null;

function closeDrawer() {
  drawerMode = null;
  drawer.classList.remove("open");
  setTimeout(() => {
    if (!drawer.classList.contains("open")) {
      drawer.hidden = true;
      drawerBody.innerHTML = "";
    }
  }, 240);
}

function openDrawer() {
  if (!drawer.hidden) return;
  drawer.hidden = false;
  requestAnimationFrame(() => drawer.classList.add("open"));
}

const LOCK = `<path d="M4.4 7V5.4a3.6 3.6 0 0 1 7.2 0V7"/><rect x="2.9" y="7" width="10.2" height="7" rx="1.6"/>`;
const LOCK_OPEN = `${LOCK}<path d="M2.6 13.6 13.4 2.8"/>`;

function openWeb(url) {
  drawerMode = "web";
  openDrawer();
  drawerBody.innerHTML = "";

  const view = document.createElement("webview");
  view.setAttribute("src", url);
  view.setAttribute("partition", "persist:reader");
  view.setAttribute("allowpopups", "false");

  const hud = document.createElement("div");
  hud.className = "web-hud";
  hud.innerHTML = `
    <button class="hud-btn" title="Reload" aria-label="Reload">
      <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <path d="M13.2 8a5.2 5.2 0 1 1-1.6-3.7"/>
        <path d="M13.4 2.6v3.1h-3.1"/>
      </svg>
    </button>
    <div class="hud-link" tabindex="0">
      <svg class="hud-lock" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"></svg>
      <span class="hud-host"></span>
      <div class="hud-pop" role="tooltip"></div>
    </div>`;

  drawerBody.append(view, hud);

  const lock = hud.querySelector(".hud-lock");
  const host = hud.querySelector(".hud-host");
  const pop = hud.querySelector(".hud-pop");

  const reflect = (raw) => {
    let parsed = null;
    try {
      parsed = new URL(raw);
    } catch {
      /* keep the last good state */
    }
    const https = parsed ? parsed.protocol === "https:" : false;
    const http = parsed ? parsed.protocol === "http:" : false;

    host.textContent = parsed ? parsed.host.replace(/^www\./, "") : raw;

    lock.innerHTML = https ? LOCK : LOCK_OPEN;
    hud.querySelector(".hud-link").classList.toggle("is-insecure", !https && http);

    if (https) {
      lock.style.color = "var(--accent)";
      pop.innerHTML =
        "<b>This link is secure.</b> This link is safe. Data you provide here will most likely be safeguarded from interception attacks.";
    } else if (http) {
      lock.style.color = "#c2705c";
      pop.innerHTML =
        "<b>This link is not secure.</b> This link is not safe. Do not provide any personal information here and proceed with caution.";
    } else {
      lock.style.color = "var(--faint)";
      pop.innerHTML = "<b>This page has no transport security.</b> Treat anything you type here with caution.";
    }
  };

  reflect(url);

  hud.querySelector(".hud-btn").addEventListener("click", () => view.reload());
  view.addEventListener("did-navigate", (event) => reflect(event.url));
  view.addEventListener("did-navigate-in-page", (event) => reflect(event.url));
}

function slidesFromMarkdown(md) {
  const parts = md
    .replace(/^!\[[^\]]*\]\(pending-[^)]*\)\s*$/gm, "")
    .split(/^\s*(?:---|___|\*\*\*)\s*$/m)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    const blocks = md.split(/^(?=##\s)/m).map((b) => b.trim()).filter(Boolean);
    return blocks.length > 1 ? blocks : [];
  }
  return parts;
}

const FONTS = {
  serif: '"Libre Baskerville", Georgia, serif',
  display: '"Instrument Serif", Georgia, serif',
  sans: '"Inter", -apple-system, system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, monospace',
};

const DECK_PROMPT = {
  system: `You are a slide designer. Reply with JSON only: no prose, no backticks, no trailing commas.

Schema:
{"title": string, "type": {"display": "serif"|"sans"|"mono", "body": "serif"|"sans"},
 "slides": [ ...5 to 9 slides... ]}

Slide objects, one of:
{"layout":"title","eyebrow":string,"title":string,"subtitle":string}
{"layout":"section","number":string,"title":string}
{"layout":"bullets","title":string,"items":[string,...]}
{"layout":"split","title":string,"body":string,"note":string}
{"layout":"stat","value":string,"label":string,"note":string}
{"layout":"quote","text":string,"attribution":string}
{"layout":"columns","title":string,"columns":[{"title":string,"items":[string,...]},...]}

Rules: 5 or 6 slides. Open on a title, close on a takeaway. At most 5 bullets or 3 columns. Labels under 10 words. Use one stat or quote at most. Choose a display face that suits the subject. Output nothing but the JSON object.`,
  prompt: (text) => `Design a slide deck for this document. Output JSON only.\n\nDocument:\n${text.slice(0, 2500)}`,
};

function parseDeck(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no json");
  return JSON.parse(raw.slice(start, end + 1));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function renderDeck(spec) {
  const deck = el("div", "slides deck");
  deck.style.setProperty("--slide-display", FONTS[spec?.type?.display] || FONTS.serif);
  deck.style.setProperty("--slide-body", FONTS[spec?.type?.body] || FONTS.serif);

  const slides = Array.isArray(spec?.slides) ? spec.slides : [];

  slides.forEach((slide) => {
    const section = el("section", `slide layout-${slide.layout || "bullets"}`);
    const inner = el("div", "slide-inner");

    switch (slide.layout) {
      case "title": {
        if (slide.eyebrow) inner.appendChild(el("p", "s-eyebrow", slide.eyebrow));
        inner.appendChild(el("h1", "s-title", slide.title || ""));
        if (slide.subtitle) inner.appendChild(el("p", "s-subtitle", slide.subtitle));
        break;
      }
      case "section": {
        if (slide.number) inner.appendChild(el("p", "s-number", slide.number));
        inner.appendChild(el("h2", "s-title", slide.title || ""));
        break;
      }
      case "stat": {
        inner.appendChild(el("p", "s-stat", slide.value || ""));
        inner.appendChild(el("p", "s-label", slide.label || ""));
        if (slide.note) inner.appendChild(el("p", "s-note", slide.note));
        break;
      }
      case "quote": {
        inner.appendChild(el("blockquote", "s-quote", slide.text || ""));
        if (slide.attribution) inner.appendChild(el("p", "s-attribution", slide.attribution));
        break;
      }
      case "columns": {
        inner.appendChild(el("h2", "s-title", slide.title || ""));
        const cols = el("div", "s-columns");
        for (const column of slide.columns ?? []) {
          const box = el("div", "s-column");
          box.appendChild(el("h3", "s-column-title", column.title || ""));
          const list = el("ul", "s-list");
          for (const item of column.items ?? []) list.appendChild(el("li", null, item));
          box.appendChild(list);
          cols.appendChild(box);
        }
        inner.appendChild(cols);
        break;
      }
      case "split": {
        inner.appendChild(el("h2", "s-title", slide.title || ""));
        if (slide.body) inner.appendChild(el("p", "s-body", slide.body));
        if (slide.note) inner.appendChild(el("p", "s-note", slide.note));
        break;
      }
      default: {
        inner.appendChild(el("h2", "s-title", slide.title || ""));
        const list = el("ul", "s-list");
        for (const item of slide.items ?? []) list.appendChild(el("li", null, item));
        inner.appendChild(list);
      }
    }

    section.appendChild(inner);
    deck.appendChild(section);
  });

  return deck;
}

function deckKey() {
  return state.path ? `reader.deck:${state.path}` : null;
}

function loadDeck() {
  const key = deckKey();
  if (!key) return null;
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

function saveDeck(spec) {
  const key = deckKey();
  if (key) localStorage.setItem(key, JSON.stringify(spec));
}

function mountDeck(deck, count) {
  const counter = el("div", "hud-count");
  counter.textContent = count > 1 ? `1 / ${count}` : "1 / 1";
  drawerBody.appendChild(deck);
  drawerBody.appendChild(counter);

  deck.addEventListener("scroll", () => {
    const index = Math.round(deck.scrollLeft / deck.clientWidth) + 1;
    counter.textContent = `${index} / ${count}`;
  });

  deck.tabIndex = 0;
  deck.addEventListener("keydown", (event) => {
    const step = deck.clientWidth;
    if (event.key === "ArrowRight" || event.key === "PageDown") {
      event.preventDefault();
      deck.scrollBy({ left: step, behavior: "smooth" });
    } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
      event.preventDefault();
      deck.scrollBy({ left: -step, behavior: "smooth" });
    }
  });
  requestAnimationFrame(() => {
    deck.scrollLeft = 0;
    deck.focus({ preventScroll: true });
  });
}

function note(text) {
  let el2 = drawerBody.querySelector(".hud-note");
  if (!el2) {
    el2 = el("p", "hud-note");
    drawerBody.appendChild(el2);
  }
  el2.textContent = text;
}

function actionButton(label, onClick) {
  const btn = el("button", "hud-action", label);
  btn.type = "button";
  btn.addEventListener("click", onClick);
  drawerBody.appendChild(btn);
  return btn;
}

async function generateSlides() {
  const label = "Designing slides…";
  const btn = drawerBody.querySelector(".hud-action");
  if (btn) {
    btn.disabled = true;
    btn.textContent = label;
    btn.classList.add("busy");
  }

  const model = localStorage.getItem("reader.model") || "llama3.2:3b";
  const result = await api.ai({
    system: DECK_PROMPT.system,
    prompt: DECK_PROMPT.prompt(state.text),
    model,
  });

  if (!result?.ok) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Make slides";
      btn.classList.remove("busy");
    }
    note(`Ollama didn't answer (${result?.error || "unknown"}). Start it with \`ollama serve\`.`);
    return;
  }

  try {
    const spec = parseDeck(result.text);
    saveDeck(spec);
    paintSlides();
  } catch (err) {
    console.warn("[deck] unusable reply", result.text);
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Make slides";
      btn.classList.remove("busy");
    }
    note("The model answered, but not with a deck the reader could read. Try again.");
  }
}

function paintSlides() {
  drawerBody.innerHTML = "";

  const spec = loadDeck();
  if (spec) {
    const slides = Array.isArray(spec.slides) ? spec.slides : [];
    mountDeck(renderDeck(spec), slides.length);
    actionButton("Redesign", generateSlides);
    return;
  }

  const parts = slidesFromMarkdown(state.text);
  if (parts.length) {
    const deck = el("div", "slides");
    parts.forEach((part) => {
      const slide = el("section", "slide");
      const inner = el("div", "slide-inner");
      inner.innerHTML = marked.parse(part);
      slide.appendChild(inner);
      deck.appendChild(slide);
    });
    mountDeck(deck, parts.length);
  } else {
    const empty = el("div", "slide slide-empty");
    empty.innerHTML =
      "<p>Separate slides with a line containing <code>---</code>, or let the model lay one out.</p>";
    drawerBody.appendChild(empty);
  }

  actionButton(spec ? "Redesign" : "Make slides", generateSlides);
}

function openSlides() {
  if (drawerMode === "slides" && drawer.classList.contains("open")) {
    closeDrawer();
    return;
  }
  drawerMode = "slides";
  openDrawer();
  paintSlides();
}

$("drawerClose").addEventListener("click", closeDrawer);
$("slidesBtn").addEventListener("click", () => {
  if (view === "chat") setView("doc");
  openSlides();
});

window.__openWeb = openWeb;

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && drawer.classList.contains("open")) {
    closeDrawer();
  }
});

/* links in the page open in the drawer */

editor.view.contentDOM.addEventListener("click", (event) => {
  const pos = editor.view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (pos == null) return;
  const line = editor.view.state.doc.lineAt(pos);
  const offset = pos - line.from;

  for (const match of line.text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
    const start = match.index;
    const end = start + match[0].length;
    if (offset < start || offset > end) continue;

    const href = match[2].trim();
    if (/^https?:/i.test(href)) {
      event.preventDefault();
      openWeb(href);
    } else if (/\.(md|markdown|mdown)$/i.test(href) && state.path) {
      event.preventDefault();
      const target = new URL(href, "file://" + dirName(state.path) + "/");
      open(decodeURIComponent(target.pathname));
    }
    return;
  }
});

/* ---------------------------------------------------------------- wiring -- */

openBtn.addEventListener("click", () => api.open());

chatBtn.addEventListener("click", () => setView(view === "chat" ? "doc" : "chat"));

newChatBtn.addEventListener("click", () => chat.clear());

sourceBtn.addEventListener("click", () => {
  if (view === "chat") setView("doc");
  toggleSource();
});

themeBtn.addEventListener("click", () =>
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"),
);

function toggleSource() {
  if (state.readonly) return;
  state.source = !state.source;
  editor.sourceMode(state.source);
  sourceBtn.classList.toggle("on", state.source);
}

document.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!mod) return;
  if (e.key.toLowerCase() === "e") {
    e.preventDefault();
    toggleSource();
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

api.onChanged(({ path, text }) => {
  if (path !== state.path || !path) return;
  if (text === state.text) return;
  if (state.dirty) return; // never clobber what you are writing
  load(path, text, editor.view.scrollDOM.scrollTop);
});

api.onMenu("theme", (theme) => applyTheme(theme));

api.onMenu("model", (name) => {
  localStorage.setItem("reader.model", name);
  state.models = state.models || [];
  chat.setModel();
  syncMenu();
});

api.onMenu("welcome", () => openWelcome());
api.onMenu("find", () => {
  editor.view.focus();
  editor.view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", { key: "f", code: "KeyF", metaKey: true, bubbles: true, cancelable: true }),
  );
});

api.onMenu("refresh-models", async () => {
  const result = await api.models();
  state.models = result?.models ?? [];
  chat.setModel();
  syncMenu();
});

api.onMenu("folder-attached", async ({ path: folderPath, count }) => {
  const folders = attachedFolders().filter((f) => f.path !== folderPath);
  localStorage.setItem("reader.folders", JSON.stringify([{ path: folderPath, count }, ...folders]));
  await paintRecents();
  syncMenu();
});

api.onMenu("folder-detached", async () => {
  localStorage.setItem("reader.folders", JSON.stringify([]));
  await paintRecents();
  syncMenu();
});

api.onMenu("save", () => save(false));
api.onMenu("save-as", () => save(true));
api.onMenu("toggle-mode", () => toggleSource());
api.onMenu("toggle-theme", () =>
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"),
);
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

  applyListCollapsed(localStorage.getItem("reader.listCollapsed") === "1");

  const models = await api.models();
  state.models = models?.models ?? [];
  const chosen = localStorage.getItem("reader.model");
  if (!chosen && state.models.length) {
    const small =
      state.models.find((m) => /llama3\.2:3b/i.test(m)) ||
      state.models.find((m) => /3b/i.test(m)) ||
      state.models.find((m) => /1b|2b/i.test(m)) ||
      state.models[0];
    localStorage.setItem("reader.model", small);
  }
  chat.setModel();
  syncMenu();

  if (!localStorage.getItem("reader.onboarded")) openWelcome();
})();
