const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme } = require("electron");
const fsn = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");

// the app was called Reader before this build: carry its data over once
(() => {
  try {
    const base = app.getPath("appData");
    const from = path.join(base, "Reader");
    const to = path.join(base, app.getName());
    if (!fsn.existsSync(to) && fsn.existsSync(from)) fsn.cpSync(from, to, { recursive: true });
  } catch {
    /* migration is best-effort */
  }
})();

let win = null;
if (process.env.READER_DEBUG) console.log("argv", JSON.stringify(process.argv));
let pendingFile = process.argv.find((a) => /\.(md|markdown|mdown|txt|ipynb)$/i.test(a) && !a.startsWith("-"));

function createWindow() {
  win = new BrowserWindow({
    width: 1120,
    height: 800,
    minWidth: 560,
    minHeight: 420,
    show: false,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 18 },
    vibrancy: "under-window",
    visualEffectState: "active",
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });

  win.webContents.on("console-message", (_e, level, message) => console.log("[renderer]", level, message));

  if (process.env.FOREWORD_MOCK) {
    win.loadFile(path.join(__dirname, "mockups", "north-star.html"));
  } else {
    win.loadFile(path.join(__dirname, "renderer", "index.html"));
  }

  win.once("ready-to-show", () => {
    win.show();
    // headless checks: type into the document, then wait for the autosave
    if (process.env.READER_SAVE_TEST) {
      setTimeout(async () => {
        await win.webContents
          .executeJavaScript('window.__cm.view.dispatch({ changes: { from: 0, insert: "- typed " } })')
          .catch(() => {});
        setTimeout(() => app.quit(), 11000);
      }, 800);
    }
    if (process.env.READER_SHOT) {
      setTimeout(async () => {
        if (process.env.READER_RESET_LIST) {
          await win.webContents
            .executeJavaScript('localStorage.setItem("reader.listCollapsed","0")')
            .catch(() => {});
        }
        if (process.env.READER_COLLAPSE) {
          await win.webContents.executeJavaScript('document.getElementById("listToggle")?.click()').catch(() => {});
          await new Promise((r) => setTimeout(r, 400));
        }
        if (process.env.READER_LIB) {
          await win.webContents
            .executeJavaScript(
              'localStorage.setItem("reader.folders", JSON.stringify([{path:"/tmp/imgtest",count:4}])); location.reload()',
            )
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 2400));
        }
        if (process.env.READER_EVAL) {
          const result = await win.webContents
            .executeJavaScript(process.env.READER_EVAL)
            .catch((err) => "ERR " + err.message);
          console.log("EVAL", typeof result === "string" ? result : JSON.stringify(result));
        }
        if (process.env.READER_CHAT) {
          const prompts =
            process.env.READER_CHAT === "1"
              ? ["What's on my calendar tonight?", "And what can you actually see?"]
              : [process.env.READER_CHAT];

          await win.webContents
            .executeJavaScript('document.getElementById("chatBtn").click()')
            .catch(() => {});

          for (const prompt of prompts) {
            await win.webContents
              .executeJavaScript(`(() => {
                const input = document.getElementById("chatInput");
                input.value = ${JSON.stringify(prompt)};
                document.getElementById("chatForm").requestSubmit();
              })()`)
              .catch(() => {});
            await win.webContents
              .executeJavaScript(`new Promise((resolve) => {
                const form = document.getElementById("chatForm");
                const started = Date.now();
                const timer = setInterval(() => {
                  if (!form.classList.contains("busy") || Date.now() - started > 40000) {
                    clearInterval(timer);
                    resolve(true);
                  }
                }, 250);
              })`)
              .catch(() => {});
            await new Promise((r) => setTimeout(r, 500));
          }
        }
        if (process.env.READER_PROBE3) {
          const probe = await win.webContents
            .executeJavaScript(`(() => {
              const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
              const ws = getComputedStyle(document.querySelector(".workspace"));
              return JSON.stringify({ win: [innerWidth, innerHeight], pad: [ws.paddingTop, ws.paddingRight, ws.paddingBottom, ws.paddingLeft], main: r(".main"), side: r(".side"), shell: r(".shell") });
            })()`)
            .catch(() => "?");
          console.log("PROBE3", probe);
        }
        if (process.env.READER_PROBE2) {
          const probe = await win.webContents
            .executeJavaScript(`(() => {
              const bar = document.querySelector(".bar");
              const crumbs = document.getElementById("crumbs");
              return JSON.stringify({
                bar: bar ? Math.round(bar.getBoundingClientRect().height) : null,
                crumbText: crumbs ? crumbs.textContent : null,
                crumbHtml: crumbs ? crumbs.innerHTML.slice(0, 120) : null,
              });
            })()`)
            .catch(() => "?");
          console.log("PROBE2", probe);
        }
        if (process.env.READER_MENU_DUMP) {
          const menu = Menu.getApplicationMenu();
          const dump = (menu?.items ?? []).map((item) => ({
            label: item.label,
            sub: (item.submenu?.items ?? []).map((s) => s.label).slice(0, 8),
          }));
          console.log("MENU", JSON.stringify(dump));
        }
        if (process.env.READER_DONE) {
          await win.webContents
            .executeJavaScript(
              'localStorage.setItem("reader.onboarded","1"); const w = document.getElementById("welcome"); if (w) w.hidden = true;',
            )
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 400));
        }
        if (process.env.READER_WELCOME) {
          const target = Number(process.env.READER_WELCOME) || 1;
          await win.webContents
            .executeJavaScript('localStorage.removeItem("reader.onboarded"); location.reload()')
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 2600));
          for (let i = 1; i < target; i++) {
            await win.webContents
              .executeJavaScript('document.querySelector(".rows .row-item:not([disabled])")?.click()')
              .catch(() => {});
            await new Promise((r) => setTimeout(r, 300));
            await win.webContents
              .executeJavaScript('document.querySelector(".card-copy .primary")?.click()')
              .catch(() => {});
            await new Promise((r) => setTimeout(r, 900));
          }
          await new Promise((r) => setTimeout(r, 2600));
        }
        if (process.env.READER_DECK) {
          await win.webContents
            .executeJavaScript(`(() => {
              document.getElementById("slidesBtn").click();
              setTimeout(() => document.querySelector(".hud-action")?.click(), 300);
            })()`)
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 45000));
        }
        if (process.env.READER_HUD) {
          await win.webContents
            .executeJavaScript('document.querySelector(".hud-link")?.classList.add("hover")')
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 300));
        }
        if (process.env.READER_DRAWER === "slides") {
          await win.webContents
            .executeJavaScript('document.getElementById("slidesBtn").click()')
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 600));
        } else if (process.env.READER_DRAWER) {
          await win.webContents
            .executeJavaScript(`window.__openWeb(${JSON.stringify(process.env.READER_DRAWER)})`)
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 3500));
        }
        if (process.env.READER_AI) {
          await win.webContents
            .executeJavaScript(`(() => {
              const v = window.__cm.view;
              v.focus();
              const n = v.state.doc.length; v.dispatch({ selection: { anchor: Math.min(40, n), head: Math.min(210, n) } });
              const box = v.contentDOM.getBoundingClientRect();
              v.contentDOM.dispatchEvent(new MouseEvent("contextmenu", {
                bubbles: true, clientX: box.left + 320, clientY: box.top + 220,
              }));
              document.querySelector('.menu-item[data-id="${process.env.READER_AI}"]').click();
            })()`)
            .catch(() => {});
          await new Promise((r) => setTimeout(r, process.env.READER_AI === "diagram" ? 18000 : 9000));
        }
        if (process.env.READER_FIND) {
          await win.webContents
            .executeJavaScript(`(() => {
              const v = window.__cm.view;
              v.focus();
              v.contentDOM.dispatchEvent(new KeyboardEvent("keydown", {
                key: "f", code: "KeyF", metaKey: true, bubbles: true, cancelable: true,
              }));
            })()`)
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 400));
        }
        if (process.env.READER_MENU) {
          await win.webContents
            .executeJavaScript(`(() => {
              const v = window.__cm.view;
              v.focus();
              v.dispatch({ selection: { anchor: 10, head: 90 } });
              const box = v.contentDOM.getBoundingClientRect();
              v.contentDOM.dispatchEvent(new MouseEvent("contextmenu", {
                bubbles: true, clientX: box.left + 320, clientY: box.top + 220,
              }));
            })()`)
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 400));
        }
        if (process.env.READER_THEME) {
          await win.webContents
            .executeJavaScript(`document.documentElement.dataset.theme = "${process.env.READER_THEME}"`)
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 200));
        }
        if (process.env.READER_EDIT) {
          await win.webContents
            .executeJavaScript('window.__cm.view.focus(); window.__cm.view.dispatch({ selection: { anchor: 6 } });')
            .catch(() => {});
          await new Promise((r) => setTimeout(r, 400));
        }
        const bounds = process.env.READER_STRIP
          ? { x: Math.max(0, win.getContentBounds().width - 70), y: 0, width: 70, height: 420 }
          : undefined;
        await new Promise((r) => setTimeout(r, 500));
        const image = await win.webContents.capturePage(bounds);
        require("node:fs").writeFileSync(process.env.READER_SHOT, image.toPNG());
        // let storage flush before the process goes away
        await new Promise((r) => setTimeout(r, 900));
        app.quit();
      }, 1200);
    }
  });

  win.webContents.once("did-finish-load", () => {
    if (pendingFile) {
      openPath(pendingFile).catch((err) => console.error("open failed", err));
      pendingFile = null;
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
}

async function openPath(filePath) {
  const text = await fs.readFile(filePath, "utf8");
  if (win) {
    win.webContents.send("file:opened", { path: filePath, text });
    win.setTitle(path.basename(filePath));
    watchFile(filePath);
  }
}

async function pickFile() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    properties: ["openFile"],
    filters: [
      { name: "Text and notebooks", extensions: ["md", "markdown", "mdown", "txt", "ipynb"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  if (canceled || !filePaths[0]) return;
  await openPath(filePaths[0]);
}

ipcMain.handle("dialog:open", async () => {
  await pickFile();
});

ipcMain.handle("file:read", async (_event, filePath) => {
  const text = await fs.readFile(filePath, "utf8");
  return { path: filePath, text };
});

ipcMain.handle("file:save", async (_event, { path: filePath, text }) => {
  await fs.writeFile(filePath, text, "utf8");
  return true;
});

ipcMain.handle("file:saveAs", async (_event, { text, suggested }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: suggested || "untitled.md",
    filters: [{ name: "Markdown", extensions: ["md"] }],
  });
  if (canceled || !filePath) return null;
  await fs.writeFile(filePath, text, "utf8");
  win.setTitle(path.basename(filePath));
  return filePath;
});

ipcMain.handle("shell:external", async (_event, url) => {
  if (/^https?:\/\//i.test(url)) await shell.openExternal(url);
});

ipcMain.handle("shell:reveal", async (_event, target) => {
  if (typeof target !== "string") return;
  if (/\.[^/]+$/.test(target)) shell.showItemInFolder(target);
  else shell.openPath(target);
});

ipcMain.handle("ai:models", async () => {
  try {
    const res = await fetch("http://127.0.0.1:11434/api/tags");
    if (!res.ok) throw new Error(String(res.status));
    const json = await res.json();
    return { ok: true, models: (json.models ?? []).map((m) => m.name) };
  } catch (err) {
    return { ok: false, error: String(err?.message || err), models: [] };
  }
});

async function pickFolder() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    properties: ["openDirectory"],
    buttonLabel: "Attach folder",
  });
  if (canceled || !filePaths[0]) return null;

  const root = filePaths[0];
  let count = 0;
  const walk = async (dir, depth) => {
    if (depth > 4) return;
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (/\.(md|markdown|mdown|txt|ipynb)$/i.test(entry.name)) count += 1;
    }
  };
  await walk(root, 0);

  return { path: root, count };
}

ipcMain.handle("folder:pick", () => pickFolder());

ipcMain.handle("ai:run", async (_event, payload) => {
  const model = payload?.model || process.env.READER_MODEL || "llama3.2:3b";
  const started = Date.now();
  try {
    const res = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0.2 },
        messages: [
          { role: "system", content: payload?.system ?? "" },
          { role: "user", content: payload?.prompt ?? "" },
        ],
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const json = await res.json();
    return { ok: true, text: (json.message?.content ?? "").trim(), model: json.model || model, ms: Date.now() - started };
  } catch (err) {
    return { ok: false, error: String(err?.message || err), model, ms: Date.now() - started };
  }
});

const chats = new Map();

ipcMain.handle("ai:chat", async (event, payload) => {
  const id = payload?.id || String(Date.now());
  const model = payload?.model || process.env.READER_MODEL || "llama3.2:3b";
  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  const controller = new AbortController();
  chats.set(id, controller);
  const started = Date.now();

  try {
    const res = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: true,
        options: { temperature: 0.4 },
        messages,
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    let text = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });

      let newline;
      while ((newline = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (!line) continue;

        let json = null;
        try {
          json = JSON.parse(line);
        } catch {
          continue;
        }
        if (json.error) throw new Error(json.error);

        const delta = json.message?.content ?? "";
        if (delta) {
          text += delta;
          if (!event.sender.isDestroyed()) event.sender.send("ai:delta", { id, delta });
        }
      }
    }

    return { ok: true, text, model, ms: Date.now() - started };
  } catch (err) {
    return {
      ok: false,
      aborted: controller.signal.aborted,
      error: String(err?.message || err),
      model,
      ms: Date.now() - started,
    };
  } finally {
    chats.delete(id);
  }
});

ipcMain.handle("ai:cancel", (_event, id) => {
  const controller = chats.get(id);
  if (controller) controller.abort();
  return true;
});

let watcher = null;

function watchFile(filePath) {
  if (watcher) {
    watcher.close();
    watcher = null;
  }
  if (!filePath) return;
  try {
    watcher = require("node:fs").watch(filePath, { persistent: false }, async () => {
      try {
        const text = await fs.readFile(filePath, "utf8");
        win?.webContents.send("file:changed", { path: filePath, text });
      } catch {
        /* the file may be mid-write; the next event will carry it */
      }
    });
  } catch {
    /* watching is best-effort */
  }
}

ipcMain.handle("asset:write", async (_event, { base, name, data }) => {
  if (!base) throw new Error("save the document first");
  const dir = path.join(base, "diagrams");
  await fs.mkdir(dir, { recursive: true });

  const slug =
    String(name || "diagram")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "diagram";

  let file = `${slug}.svg`;
  let n = 2;
  for (;;) {
    try {
      await fs.access(path.join(dir, file));
      file = `${slug}-${n++}.svg`;
    } catch {
      break;
    }
  }

  await fs.writeFile(path.join(dir, file), data, "utf8");
  return `diagrams/${file}`;
});

ipcMain.handle("file:watch", (_event, filePath) => {
  watchFile(filePath);
});

ipcMain.handle("app:theme", () => (nativeTheme.shouldUseDarkColors ? "dark" : "light"));

app.on("open-file", async (event, filePath) => {
  event.preventDefault();
  if (win) await openPath(filePath);
  else pendingFile = filePath;
});

const menuState = { theme: "light", model: "", models: [], folders: [] };

function send(channel, arg) {
  win?.webContents.send(channel, arg);
}

function buildMenu() {
  const dark = menuState.theme === "dark";
  const folder = menuState.folders[0];

  const connectorLines = [
    {
      label: folder ? `This Mac — ${folder.path}` : "This Mac — attach a folder…",
      click: async () => {
        const picked = await pickFolder();
        if (picked) send("menu:folder-attached", picked);
      },
    },
    folder ? { label: "Detach this folder", click: () => send("menu:folder-detached") } : null,
    { type: "separator" },
    { label: "Messages — needs Full Disk Access", enabled: false },
    { label: "Mail — not yet", enabled: false },
    { label: "Calendar — not yet", enabled: false },
    { type: "separator" },
    { label: "Web panel — built in", type: "checkbox", checked: true, enabled: false },
  ].filter(Boolean);

  const modelLines = menuState.models.length
    ? [
        ...menuState.models.slice(0, 10).map((name) => ({
          label: name,
          type: "radio",
          checked: name === menuState.model,
          click: () => send("menu:model", name),
        })),
        { type: "separator" },
        { label: "Refresh models", click: () => send("menu:refresh-models") },
      ]
    : [{ label: "Ollama isn't answering", enabled: false }, { label: "Refresh models", click: () => send("menu:refresh-models") }];

  const template = [
    {
      label: app.getName(),
      submenu: [
        { role: "about" },
        { type: "separator" },
        { label: "Set up…", click: () => send("menu:welcome") },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "Open…", accelerator: "CmdOrCtrl+O", click: () => pickFile() },
        { type: "separator" },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: () => send("menu:save") },
        { label: "Save As…", accelerator: "Shift+CmdOrCtrl+S", click: () => send("menu:save-as") },
        { type: "separator" },
        { role: "close" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
        { type: "separator" },
        { label: "Find…", accelerator: "CmdOrCtrl+F", click: () => send("menu:find") },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Theme",
          submenu: [
            { label: "Light", type: "radio", checked: !dark, click: () => send("menu:theme", "light") },
            { label: "Dark", type: "radio", checked: dark, click: () => send("menu:theme", "dark") },
          ],
        },
        { label: "Source", accelerator: "CmdOrCtrl+E", click: () => send("menu:toggle-mode") },
        { type: "separator" },
        { label: "Bigger Text", accelerator: "CmdOrCtrl+Plus", click: () => send("menu:zoom", 1) },
        { label: "Smaller Text", accelerator: "CmdOrCtrl+-", click: () => send("menu:zoom", -1) },
        { type: "separator" },
        { role: "reload" },
        { role: "toggleDevTools" },
      ],
    },
    { label: "Model", submenu: modelLines },
    { label: "Connectors", submenu: connectorLines },
    { role: "windowMenu" },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle("menu:state", (_event, next) => {
  Object.assign(menuState, next);
  buildMenu();
  return true;
});

ipcMain.handle("library:list", async (_event, root) => {
  if (typeof root !== "string") return [];
  const files = [];
  const walk = async (dir, depth) => {
    if (depth > 5 || files.length > 400) return;
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "diagrams") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (/\.(md|markdown|mdown|txt|ipynb)$/i.test(entry.name)) {
        let mtime = 0;
        try {
          mtime = (await fs.stat(full)).mtimeMs;
        } catch {}
        files.push({ path: full, name: entry.name, dir: path.basename(path.dirname(full)), mtime });
      }
    }
  };
  await walk(root, 0);
  return files.sort((a, b) => b.mtime - a.mtime).slice(0, 200);
});

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
