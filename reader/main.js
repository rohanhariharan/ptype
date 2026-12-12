const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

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

  win.loadFile(path.join(__dirname, "renderer", "index.html"));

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
        const image = await win.webContents.capturePage(bounds);
        require("node:fs").writeFileSync(process.env.READER_SHOT, image.toPNG());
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

ipcMain.handle("folder:pick", async () => {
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
});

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

function buildMenu() {
  const template = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    {
      label: "File",
      submenu: [
        { label: "Open…", accelerator: "CmdOrCtrl+O", click: () => pickFile() },
        { type: "separator" },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: () => win?.webContents.send("menu:save") },
        { label: "Save As…", accelerator: "Shift+CmdOrCtrl+S", click: () => win?.webContents.send("menu:save-as") },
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
      ],
    },
    {
      label: "View",
      submenu: [
        { label: "Toggle Editor", accelerator: "CmdOrCtrl+E", click: () => win?.webContents.send("menu:toggle-mode") },
        { label: "Toggle Theme", accelerator: "Shift+CmdOrCtrl+L", click: () => win?.webContents.send("menu:toggle-theme") },
        { type: "separator" },
        { label: "Bigger Text", accelerator: "CmdOrCtrl+Plus", click: () => win?.webContents.send("menu:zoom", 1) },
        { label: "Smaller Text", accelerator: "CmdOrCtrl+-", click: () => win?.webContents.send("menu:zoom", -1) },
        { type: "separator" },
        { role: "reload" },
        { role: "toggleDevTools" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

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
