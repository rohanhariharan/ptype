'use strict';

const { app, BrowserWindow, WebContentsView, ipcMain, dialog, shell } = require('electron');
const { spawn, execFile } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');

/**
 * The engine this shell drives. In development it sits beside the app; in a
 * packaged build it is copied into Resources/server and the asar is read-only,
 * so both the engine and its database move out of the bundle.
 */
const ENGINE = app.isPackaged
  ? path.join(process.resourcesPath, 'server', 'server.mjs')
  : path.join(__dirname, '..', 'server', 'dist', 'server.mjs');

/** Its own history, so opening this app never writes over the real console's. */
const dataDir = () =>
  app.isPackaged ? path.join(app.getPath('userData'), 'engine') : path.join(__dirname, '.data');

let engine = null;
let enginePort = 0;
let win = null;
let browserView = null;

/** Ask the OS for a port, then let go of it and hand it to the engine. */
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function healthy(port, timeoutMs = 300) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: ac.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}


/* ─────────────────────────── computer access ───────────────────────────
 * One loopback service, two things: a whitelist of read-only AppleScripts for
 * the apps people keep their life in, and Spotlight. No MCP, no connector: the
 * engine gets a URL and a token at spawn and calls it like any other tool.
 *
 * Every script here only *reads*. Anything that writes to another app has to be
 * added deliberately, and macOS will ask for Automation permission the first
 * time each app is touched.
 */
const COMPUTER_SCRIPTS = {
  apps: `
    tell application "System Events" to get name of every process whose background only is false
  `,
  windows: `
    tell application "System Events"
      set out to ""
      repeat with p in (every process whose background only is false)
        set pn to name of p
        repeat with w in (windows of p)
          set out to out & pn & " — " & (name of w) & linefeed
        end repeat
      end repeat
      return out
    end tell
  `,
  notes: `
    tell application "Notes"
      set out to ""
      set n to 0
      repeat with aNote in notes
        set n to n + 1
        if n > 8 then exit repeat
        set out to out & "## " & (name of aNote) & linefeed & (body of aNote) & linefeed & linefeed
      end repeat
      return out
    end tell
  `,
  reminders: `
    tell application "Reminders"
      set out to ""
      repeat with r in (reminders whose completed is false)
        set out to out & "- " & (name of r) & linefeed
      end repeat
      return out
    end tell
  `,
  calendar: `
    tell application "Calendar"
      set out to ""
      set today to current date
      repeat with c in calendars
        repeat with e in (events of c whose start date ≥ today)
          set out to out & (start date of e) & " — " & (summary of e) & linefeed
        end repeat
      end repeat
      return out
    end tell
  `,
  mail: `
    tell application "Mail"
      set out to ""
      set n to 0
      repeat with m in (messages of inbox whose read status is false)
        set n to n + 1
        if n > 12 then exit repeat
        set out to out & "- " & (sender of m) & " — " & (subject of m) & linefeed
      end repeat
      return out
    end tell
  `,
  browserSafari: `
    tell application "Safari"
      if (count of windows) is 0 then return ""
      return (name of current tab of front window) & linefeed & (URL of current tab of front window)
    end tell
  `,
  browserChrome: `
    tell application "Google Chrome"
      if (count of windows) is 0 then return ""
      return (title of active tab of front window) & linefeed & (URL of active tab of front window)
    end tell
  `,
  browserArc: `
    tell application "Arc"
      if (count of windows) is 0 then return ""
      return (title of active tab of front window) & linefeed & (URL of active tab of front window)
    end tell
  `,
};

let computerServer = null;
let computerBase = '';
let computerToken = '';

function runAppleScript(script) {
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 20_000 }, (err, stdout, stderr) => {
      if (err) resolve({ ok: false, error: String(stderr || err.message).trim().slice(0, 600) });
      else resolve({ ok: true, output: String(stdout).trim().slice(0, 20_000) });
    });
  });
}

function runShell(args) {
  return new Promise((resolve) => {
    execFile(args[0], args.slice(1), { timeout: 20_000 }, (err, stdout, stderr) => {
      if (err) resolve({ ok: false, error: String(stderr || err.message).trim().slice(0, 600) });
      else resolve({ ok: true, output: String(stdout).trim().slice(0, 20_000) });
    });
  });
}

async function computerAnswer(action, query) {
  if (action === 'browser') {
    for (const key of ['browserSafari', 'browserChrome', 'browserArc']) {
      const out = await runAppleScript(COMPUTER_SCRIPTS[key]);
      if (out.ok && out.output) return out;
    }
    return { ok: true, output: '(no browser tab open)' };
  }
  if (action === 'files') {
    const q = String(query || '').trim();
    if (!q) return { ok: false, error: 'a query is needed' };
    const out = await runShell(['/usr/bin/mdfind', q]);
    if (out.ok) {
      out.output = out.output
        .split('\n')
        .filter((line) => line.startsWith('/'))
        .slice(0, 20)
        .join('\n');
    }
    return out;
  }
  const script = COMPUTER_SCRIPTS[action];
  if (!script) return { ok: false, error: `unknown action "${action}"` };
  const out = await runAppleScript(script);
  if (out.ok && !out.output) return { ok: true, output: '(nothing there)' };
  return out;
}

async function startComputer() {
  const http = require('node:http');
  const { randomUUID } = require('node:crypto');
  computerToken = randomUUID();
  computerServer = http.createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${computerToken}`) return send(401, { error: 'unauthorized' });
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/health') return send(200, { ok: true });
    if (url.pathname === '/ask') {
      const action = url.searchParams.get('action') || '';
      const query = url.searchParams.get('query') || '';
      try {
        return send(200, await computerAnswer(action, query));
      } catch (err) {
        return send(200, { ok: false, error: String(err.message || err) });
      }
    }
    if (url.pathname === '/actions') return send(200, { actions: [...new Set([...Object.keys(COMPUTER_SCRIPTS).map((k) => k.replace(/^browser[A-Z].*/, 'browser')), 'files'])] });
    return send(404, { error: 'not found' });
  });
  await new Promise((resolve) => computerServer.listen(0, '127.0.0.1', resolve));
  computerBase = `http://127.0.0.1:${computerServer.address().port}`;
}


/* The icon of the app a read came from, so the transcript shows the Notes
 * icon rather than a generic eye. macOS keeps these as .icns; sips turns one
 * into a PNG once and we cache the data URL. */
const APP_BUNDLES = {
  notes: ['/System/Applications/Notes.app', 'AppIcon.icns'],
  reminders: ['/System/Applications/Reminders.app', 'AppIcon.icns'],
  calendar: ['/System/Applications/Calendar.app', 'AppIcon.icns'],
  mail: ['/System/Applications/Mail.app', 'ApplicationIcon.icns'],
  browser: ['/Applications/Safari.app', 'AppIconUpdated.icns'],
  files: ['/System/Library/CoreServices/Finder.app', 'AppIcon.icns'],
  apps: ['/System/Library/CoreServices/Finder.app', 'AppIcon.icns'],
  windows: ['/System/Library/CoreServices/Finder.app', 'AppIcon.icns'],
};
const iconCache = new Map();

async function appIcon(key) {
  const name = String(key || '').toLowerCase();
  if (iconCache.has(name)) return iconCache.get(name);
  const entry = APP_BUNDLES[name];
  if (!entry) return null;
  const icns = path.join(entry[0], 'Contents', 'Resources', entry[1]);
  const out = path.join(app.getPath('temp'), `ptype-icon-${name}.png`);
  await new Promise((resolve) => {
    execFile('/usr/bin/sips', ['-s', 'format', 'png', '-Z', '64', icns, '--out', out], { timeout: 10_000 }, () => resolve());
  });
  try {
    const b64 = fs.readFileSync(out).toString('base64');
    const url = `data:image/png;base64,${b64}`;
    iconCache.set(name, url);
    return url;
  } catch {
    iconCache.set(name, null);
    return null;
  }
}

/**
 * Start the engine. Electron's own binary runs it as Node: the packaged app
 * ships no separate runtime, and in development `node` may not be on PATH.
 */
async function startEngine() {
  if (!fs.existsSync(ENGINE)) {
    throw new Error(`engine missing at ${ENGINE} — run: npm run build:api`);
  }

  const data = dataDir();
  fs.mkdirSync(data, { recursive: true });
  enginePort = await freePort();

  // one-time: the database used to be named after the old product
  const dbPath = path.join(data, 'ptype.db');
  const legacyDb = path.join(data, 'typecode.db');
  if (!fs.existsSync(dbPath) && fs.existsSync(legacyDb)) {
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(legacyDb + suffix)) fs.renameSync(legacyDb + suffix, dbPath + suffix);
    }
  }

  engine = spawn(process.execPath, [ENGINE], {
    cwd: data,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(enginePort),
      PTYPE_DB: path.join(data, 'ptype.db'),
      PTYPE_COMPUTER_URL: computerBase,
      PTYPE_COMPUTER_TOKEN: computerToken,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  engine.stdout.on('data', (b) => process.stdout.write(`[engine] ${b}`));
  engine.stderr.on('data', (b) => process.stderr.write(`[engine] ${b}`));
  engine.on('exit', (code) => {
    engine = null;
    if (code !== 0 && !app.isQuitting) console.error(`[engine] exited ${code}`);
  });

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await healthy(enginePort)) return;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('engine did not come up within 20s');
}

/**
 * The in-app browser: a real Chromium view, not an iframe. It floats over the
 * window at whatever rectangle the renderer says its panel occupies, so the
 * page cannot reach the app's DOM and the app cannot reach the page.
 */
function ensureBrowserView() {
  if (browserView) return browserView;

  browserView = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  browserView.setBackgroundColor('#1b1c1f');
  win.contentView.addChildView(browserView);

  const wc = browserView.webContents;
  const push = () => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('browser:state', {
      url: wc.getURL(),
      title: wc.getTitle(),
      canGoBack: wc.canGoBack(),
      canGoForward: wc.canGoForward(),
      loading: wc.isLoading(),
    });
  };

  for (const ev of ['did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading', 'page-title-updated']) {
    wc.on(ev, push);
  }
  wc.on('did-fail-load', (_e, code, desc, url) => {
    if (code === -3) return; // aborted, usually because the person navigated again
    win.webContents.send('browser:state', { url, failed: desc, loading: false });
  });

  // a link that wants a new window just goes to the same panel
  wc.setWindowOpenHandler(({ url }) => {
    wc.loadURL(url);
    return { action: 'deny' };
  });

  return browserView;
}

function closeBrowserView() {
  if (!browserView) return;
  try {
    win.contentView.removeChildView(browserView);
  } catch {
    /* already gone */
  }
  browserView.webContents.close();
  browserView = null;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 880,
    minHeight: 560,
    backgroundColor: '#1b1c1f',
    // the shell draws its own head; the lights float over it
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  // Renderer logs belong in the terminal during development.
  win.webContents.on('console-message', (event, level, message, line, source) => {
    console.log(`[renderer] ${message} (${source}:${line})`);
  });
  win.webContents.on('preload-error', (_e, p, err) => console.error('[preload]', p, err));

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (process.argv.includes('--dev')) win.webContents.openDevTools({ mode: 'detach' });

  // `--open-url <url>`: show the in-app browser on boot.
  const urlAt = process.argv.indexOf('--open-url');
  if (urlAt > -1 && process.argv[urlAt + 1]) {
    const target = process.argv[urlAt + 1];
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        win.webContents.send('app:open-url', target);
        console.log('[open-url]', target);
      }, 1800);
    });
  }

  // `--shot <file>`: draw the window once, save it, quit. Used to check the
  // real Electron chrome without grabbing the person's screen.
  const shotAt = process.argv.indexOf('--shot');
  if (shotAt > -1) {
    const out = process.argv[shotAt + 1] || path.join(__dirname, 'shot.png');
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(out, img.toPNG());
        console.log('shot:', out);
        // the browser is a separate native view; it is not in the window capture
        if (browserView) {
          const bimg = await browserView.webContents.capturePage();
          const bpath = out.replace(/\.png$/, '-browser.png');
          fs.writeFileSync(bpath, bimg.toPNG());
          console.log('shot:', bpath);
        }
        app.isQuitting = true;
        app.quit();
      }, 4500);
    });
  }

  // External links leave the app, never this window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(async () => {
  try {
    await startComputer();
  await startEngine();
  } catch (err) {
    dialog.showErrorBox('Engine failed to start', String(err.message ?? err));
    app.quit();
    return;
  }

  ipcMain.handle('engine:base', () => `http://127.0.0.1:${enginePort}`);
ipcMain.handle('computer:info', () => ({ base: computerBase, actions: [...Object.keys(COMPUTER_SCRIPTS), 'files'] }));
ipcMain.handle('computer:ask', (_e, action, query) => computerAnswer(String(action || ''), query ? String(query) : ''));
ipcMain.handle('computer:icon', (_e, key) => appIcon(String(key || '')));

  ipcMain.handle('shell:openPath', async (_e, target) => {
    if (typeof target !== 'string' || !target) return { ok: false, error: 'path required' };
    const err = await shell.openPath(target);
    return err ? { ok: false, error: err } : { ok: true };
  });

  ipcMain.handle('browser:open', async (_e, { url, rect }) => {
    if (!win) return { ok: false };
    const view = ensureBrowserView();
    if (rect) view.setBounds(rect);
    try {
      const parsed = new URL(String(url));
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return { ok: false, error: 'http(s) only' };
      await view.webContents.loadURL(parsed.toString());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('browser:bounds', (_e, rect) => {
    if (browserView && rect) browserView.setBounds(rect);
    return { ok: true };
  });

  ipcMain.handle('browser:navigate', async (_e, url) => {
    if (!browserView) return { ok: false };
    try {
      await browserView.webContents.loadURL(String(url));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('browser:action', (_e, action) => {
    if (!browserView) return { ok: false };
    const wc = browserView.webContents;
    if (action === 'back' && wc.canGoBack()) wc.goBack();
    if (action === 'forward' && wc.canGoForward()) wc.goForward();
    if (action === 'reload') wc.reload();
    if (action === 'stop') wc.stop();
    if (action === 'open-external') return shell.openExternal(wc.getURL()).then(() => ({ ok: true }));
    return { ok: true };
  });

  ipcMain.handle('browser:close', () => {
    closeBrowserView();
    return { ok: true };
  });

  ipcMain.handle('dialog:pickFolder', async () => {
    const picked = await dialog.showOpenDialog(win, {
      title: 'Open a folder',
      properties: ['openDirectory', 'createDirectory'],
      buttonLabel: 'Open',
    });
    return picked.canceled ? null : picked.filePaths[0] ?? null;
  });

  createWindow();

  // the chrome cube, as a static frame
  const iconPath = path.join(__dirname, 'renderer', 'icon.png');
  if (fs.existsSync(iconPath)) {
    if (process.platform === 'darwin' && app.dock) app.dock.setIcon(iconPath);
    win.setIcon(iconPath);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  app.isQuitting = true;
  closeBrowserView();
  if (engine) {
    engine.kill();
    engine = null;
  }
});

app.on('window-all-closed', () => app.quit());
