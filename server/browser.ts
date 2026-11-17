import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize, resolve } from 'node:path';

/**
 * A browser check without a browser dependency. It drives a system Chrome or
 * a Playwright-cached Chromium over the DevTools protocol, so the packaged
 * engine can still screenshot and inspect a page.
 */

export function checksRoot(): string {
  return process.env.PTYPE_CHECKS_DIR?.trim() || join(homedir(), '.config', 'ptype', 'checks');
}

export interface UiViewport {
  label: string;
  width: number;
  height: number;
}

export interface UiShot {
  label: string;
  width: number;
  height: number;
  path: string;
}

export interface UiCheckResult {
  ok: boolean;
  line: string;
  detail: string;
  shots: UiShot[];
  report?: string;
  warnings: string[];
}

interface UiMetrics {
  title: string;
  url: string;
  overflow: number;
  scrollWidth: number;
  clientWidth: number;
  bodyText: number;
  h1: number;
  classes: string[];
  cssClasses: string[];
  sheetErrors: number;
  brokenImages: string[];
  missingAlt: number;
  hidden: number;
  viewportMeta: boolean;
  lang: string;
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function candidateBrowsers(): string[] {
  const out: string[] = [];
  const env = process.env.PTYPE_CHROME?.trim();
  if (env) out.push(env);

  // Playwright's cache is the most reliable headless Chromium on a dev Mac.
  const caches = [
    join(homedir(), 'Library', 'Caches', 'ms-playwright'),
    join(homedir(), '.cache', 'ms-playwright'),
    join(process.env.LOCALAPPDATA ?? '', 'ms-playwright'),
  ];
  for (const cache of caches) {
    try {
      for (const entry of readdirSync(cache)) {
        if (!entry.startsWith('chromium')) continue;
        const root = join(cache, entry);
        out.push(
          join(root, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
          join(root, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'),
          join(root, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          join(root, 'chrome-linux', 'chrome'),
          join(root, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
          join(root, 'chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        );
      }
    } catch {
      /* no cache */
    }
  }

  if (process.platform === 'darwin') {
    out.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    );
  } else if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      out.push(
        join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        join(base, 'Chromium', 'Application', 'chrome.exe'),
        join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      );
    }
  } else {
    out.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/usr/bin/microsoft-edge',
    );
  }
  return out;
}

export function findBrowser(): string | null {
  for (const path of candidateBrowsers()) {
    if (!path) continue;
    try {
      if (existsSync(path) && statSync(path).isFile()) return path;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

type Pending = { resolve: (value: any) => void; reject: (error: Error) => void };

class Cdp {
  private seq = 0;
  private pending = new Map<number, Pending>();
  private events = new Map<string, Array<(params: any) => void>>();
  private closed = false;

  private constructor(private ws: any) {}

  static connect(url: string, timeoutMs = 15_000): Promise<Cdp> {
    return new Promise((resolvePromise, reject) => {
      const socket = new (globalThis as any).WebSocket(url);
      const timer = setTimeout(() => {
        try {
          socket.close();
        } catch {
          /* ignore */
        }
        reject(new Error('browser connection timed out'));
      }, timeoutMs);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolvePromise(new Cdp(socket));
      });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('could not connect to the browser'));
      });
    });
  }

  constructorInit() {
    this.ws.addEventListener('message', (event: any) => {
      let message: any;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (typeof message.id === 'number') {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(String(message.error.message ?? 'browser error')));
        else pending.resolve(message.result);
        return;
      }
      if (typeof message.method === 'string') {
        for (const fn of this.events.get(message.method) ?? []) fn(message.params ?? {});
      }
    });
    this.ws.addEventListener('close', () => {
      this.closed = true;
      for (const pending of this.pending.values()) pending.reject(new Error('browser closed'));
      this.pending.clear();
    });
  }

  send(method: string, params: Record<string, unknown> = {}, timeoutMs = 20_000): Promise<any> {
    if (this.closed) return Promise.reject(new Error('browser closed'));
    const id = ++this.seq;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`browser did not answer ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolvePromise(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  on(method: string, fn: (params: any) => void) {
    const list = this.events.get(method) ?? [];
    list.push(fn);
    this.events.set(method, list);
  }

  waitFor(method: string, timeoutMs = 15_000): Promise<any> {
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for ${method}`)), timeoutMs);
      const fn = (params: any) => {
        clearTimeout(timer);
        const list = this.events.get(method) ?? [];
        this.events.set(method, list.filter((f) => f !== fn));
        resolvePromise(params);
      };
      this.on(method, fn);
    });
  }

  close() {
    this.closed = true;
    for (const pending of this.pending.values()) pending.reject(new Error('browser closed'));
    this.pending.clear();
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

function startStatic(root: string, entry: string): Promise<{ url: string; close: () => void }> {
  return new Promise((resolvePromise, reject) => {
    const server = createServer((req, res) => {
      try {
        const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
        const wanted = pathname === '/' ? entry : pathname;
        const file = normalize(join(root, wanted));
        if (file !== root && !file.startsWith(root + '/')) {
          res.writeHead(403).end('forbidden');
          return;
        }
        const target = statSync(file).isDirectory() ? join(file, 'index.html') : file;
        const body = readFileSync(target);
        res.writeHead(200, { 'content-type': MIME[extname(target).toLowerCase()] ?? 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404).end('not found');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolvePromise({ url: `http://127.0.0.1:${port}/`, close: () => server.close() });
    });
  });
}

const INSPECT = `(async () => {
  const doc = document.documentElement;
  const classes = new Set();
  for (const el of document.querySelectorAll('[class]')) {
    for (const value of el.classList) classes.add(value);
  }
  const cssClasses = new Set();
  let sheetErrors = 0;
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.type === 4) {
        try { walk(rule.cssRules); } catch {}
        continue;
      }
      const selector = rule.selectorText;
      if (!selector) continue;
      for (const part of selector.split(',')) {
        for (const match of part.matchAll(/\\.(-?[_a-zA-Z]+[_a-zA-Z0-9-]*)/g)) cssClasses.add(match[1]);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch { sheetErrors++; }
  }
  const brokenImages = [...document.images]
    .filter((img) => img.complete && img.naturalWidth === 0)
    .map((img) => img.currentSrc || img.src || '(inline)');
  const hidden = [...document.querySelectorAll('body *')]
    .filter((el) => {
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) === 0 && rect.width > 0 && rect.height > 0;
    }).length;
  try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]); } catch {}
  return {
    title: document.title,
    url: location.href,
    overflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
    scrollWidth: doc.scrollWidth,
    clientWidth: doc.clientWidth,
    bodyText: (document.body?.innerText ?? '').trim().length,
    h1: document.querySelectorAll('h1').length,
    classes: [...classes].sort(),
    cssClasses: [...cssClasses].sort(),
    sheetErrors,
    brokenImages,
    missingAlt: [...document.images].filter((img) => !img.hasAttribute('alt')).length,
    hidden,
    viewportMeta: !!document.querySelector('meta[name="viewport"]'),
    lang: document.documentElement.lang || '',
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };
})()`;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);
}

function reportHtml(result: UiCheckResult, views: Array<{ label: string; metrics: UiMetrics; shot?: UiShot }>, warnings: string[]): string {
  const rows = views
    .map(
      (view) => `<section>
  <h2>${escapeHtml(view.label)} · ${view.metrics.clientWidth}px</h2>
  <p class="verdict ${view.metrics.overflow || view.metrics.consoleErrors.length || view.metrics.pageErrors.length || view.metrics.brokenImages.length ? 'bad' : 'good'}">
    overflow ${view.metrics.overflow}px · h1 ${view.metrics.h1} · text ${view.metrics.bodyText} chars · console ${view.metrics.consoleErrors.length} · exceptions ${view.metrics.pageErrors.length} · broken images ${view.metrics.brokenImages.length}
  </p>
  ${view.shot ? `<img src="${escapeHtml(basename(view.shot.path))}" alt="${escapeHtml(view.label)} screenshot" />` : ''}
  ${view.metrics.consoleErrors.length ? `<pre>${escapeHtml(view.metrics.consoleErrors.slice(0, 10).join('\n'))}</pre>` : ''}
  ${view.metrics.pageErrors.length ? `<pre>${escapeHtml(view.metrics.pageErrors.slice(0, 10).join('\n'))}</pre>` : ''}
  ${view.metrics.brokenImages.length ? `<pre>${escapeHtml(view.metrics.brokenImages.slice(0, 10).join('\n'))}</pre>` : ''}
</section>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>UI check · ${escapeHtml(result.ok ? 'passed' : 'failed')}</title>
<style>
  :root{--ink:#171713;--paper:#f4f1e8;--line:rgba(23,23,19,.16);--bad:#b43a2a;--good:#2f6b3e}
  *{box-sizing:border-box}body{margin:0;padding:40px;background:var(--paper);color:var(--ink);font:15px/1.6 ui-sans-serif,system-ui,sans-serif}
  h1{font:400 40px/1.1 Georgia,serif;margin:0 0 8px}h2{font:600 18px ui-sans-serif,system-ui,sans-serif;margin:0 0 6px}
  .lede{font-family:ui-monospace,monospace;font-size:13px;margin:0 0 32px}.bad{color:var(--bad)}.good{color:var(--good)}
  section{margin:0 0 40px;padding-top:24px;border-top:1px solid var(--line)}img{display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:12px;margin:16px 0;background:#fff}
  pre{white-space:pre-wrap;background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px;font-size:12px}
</style></head>
<body><h1>UI check ${result.ok ? 'passed' : 'failed'}</h1><p class="lede">${escapeHtml(result.line)}</p>${warnings.length ? `<pre>${escapeHtml(warnings.join('\n'))}</pre>` : ''}${rows}</body></html>`;
}

function relPath(root: string, path: string): string {
  const r = resolve(root);
  const p = resolve(path);
  return p.startsWith(r + '/') ? p.slice(r.length + 1) : p;
}

export interface CheckUiInput {
  /** A running URL (dev server, preview). */
  url?: string;
  /** A file or directory in the project, served by a temporary static server. */
  path?: string;
  /** Absolute root used to resolve path and store the report. */
  root: string;
  /** Where the report and screenshots go; defaults to <root>/.typecode/checks. */
  outDir?: string;
  viewports?: UiViewport[];
  timeoutMs?: number;
  /** Capture the whole page, not just the first screen. */
  full?: boolean;
}

const VENDOR_CLASS = /^(lucide|radix|react|astro|svelte|ng-|v-|ember|css-|jsx-|sc-|emotion-|chakra-|mantine-|ant-|el-|ri-|fa-|bi-|icon-)/i;

const DEFAULT_VIEWPORTS: UiViewport[] = [
  { label: 'mobile', width: 390, height: 844 },
  { label: 'desktop', width: 1440, height: 900 },
];

export async function checkUi(input: CheckUiInput): Promise<UiCheckResult> {
  const root = resolve(input.root);
  const browser = findBrowser();
  if (!browser) {
    return {
      ok: false,
      line: 'UI check could not run: no Chrome or Chromium found',
      detail:
        'Set PTYPE_CHROME to a Chrome/Chromium binary, install Google Chrome, or run `npx playwright install chromium`.',
      shots: [],
      warnings: [],
    };
  }

  let served: { url: string; close: () => void } | null = null;
  let url = (input.url ?? '').trim();
  if (!url) {
    const raw = (input.path ?? '').trim();
    if (!raw) return { ok: false, line: 'UI check needs a URL or a path', detail: 'Pass url or path.', shots: [], warnings: [] };
    const target = resolve(root, raw);
    let staticRoot = root;
    let entry = '/';
    try {
      if (statSync(target).isDirectory()) {
        staticRoot = target;
        entry = '/';
      } else {
        staticRoot = dirname(target);
        entry = `/${basename(target)}`;
      }
    } catch {
      return { ok: false, line: `UI check could not find ${raw}`, detail: 'The path does not exist.', shots: [], warnings: [] };
    }
    served = await startStatic(staticRoot, entry);
    url = served.url;
  }

  const profile = mkdtempSync(join(tmpdir(), 'ptype-ui-'));
  const viewports = input.viewports?.length ? input.viewports : DEFAULT_VIEWPORTS;
  const outDir = input.outDir ?? join(checksRoot(), 'adhoc', String(Date.now()));
  mkdirSync(outDir, { recursive: true });
  const timeout = Math.max(5_000, Math.min(60_000, input.timeoutMs ?? 20_000));
  const headlessShell = /headless[-_]shell/i.test(browser);
  const args = [
    ...(headlessShell ? [] : ['--headless=new']),
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--mute-audio',
    '--force-device-scale-factor=1',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ];
  let proc: ChildProcess | null = null;
  let cdp: Cdp | null = null;
  const close = () => {
    cdp?.close();
    try {
      proc?.kill('SIGKILL');
    } catch {
      /* ignore */
    }
    served?.close();
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  };

  try {
    proc = spawn(browser, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const wsUrl = await new Promise<string>((resolvePromise, reject) => {
      let stderr = '';
      const timer = setTimeout(() => reject(new Error('browser did not start in time')), timeout);
      proc!.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
        const match = /DevTools listening on (ws:\/\/\S+)/.exec(stderr);
        if (match) {
          clearTimeout(timer);
          resolvePromise(match[1]);
        }
      });
      proc!.on('exit', () => {
        clearTimeout(timer);
        reject(new Error(stderr.trim().split('\n').slice(-3).join(' ') || 'browser exited'));
      });
    });

    const port = new URL(wsUrl).port;
    const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' })
      .then((r) => r.json() as Promise<{ webSocketDebuggerUrl?: string }>)
      .catch(() => null);
    if (!target?.webSocketDebuggerUrl) throw new Error('could not open a browser page');
    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    cdp.constructorInit();

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failed: Array<{ url: string; error: string }> = [];
    const requests = new Map<string, string>();
    cdp.on('Runtime.consoleAPICalled', (params: any) => {
      if (params?.type !== 'error') return;
      const text = (params.args ?? [])
        .map((arg: any) => String(arg.value ?? arg.description ?? arg.type ?? ''))
        .join(' ')
        .trim();
      if (text) consoleErrors.push(text.slice(0, 300));
    });
    cdp.on('Runtime.exceptionThrown', (params: any) => {
      const details = params?.exceptionDetails;
      const text = String(details?.exception?.description ?? details?.text ?? 'uncaught exception');
      pageErrors.push(text.slice(0, 300));
    });
    cdp.on('Log.entryAdded', (params: any) => {
      const entry = params?.entry;
      if (entry?.level !== 'error') return;
      const text = String(entry.text ?? entry.url ?? 'log error').trim();
      if (text) consoleErrors.push(text.slice(0, 300));
    });
    cdp.on('Network.requestWillBeSent', (params: any) => {
      if (params?.requestId && params?.request?.url) requests.set(params.requestId, params.request.url);
    });
    cdp.on('Network.loadingFailed', (params: any) => {
      const requestUrl = requests.get(params?.requestId) ?? '';
      if (!requestUrl || requestUrl.startsWith('data:')) return;
      failed.push({ url: requestUrl, error: String(params?.errorText ?? 'failed') });
    });

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable').catch(() => null);
    await cdp.send('Network.enable');

    const views: Array<{ label: string; metrics: UiMetrics; shot?: UiShot }> = [];
    const shots: UiShot[] = [];
    let origin = '';
    try {
      origin = new URL(url).origin;
    } catch {
      origin = '';
    }

    for (const viewport of viewports) {
      consoleErrors.length = 0;
      pageErrors.length = 0;
      failed.length = 0;
      requests.clear();
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: viewport.width <= 480,
      });
      const loaded = cdp.waitFor('Page.loadEventFired', timeout);
      await cdp.send('Page.navigate', { url });
      await loaded.catch(() => null);
      await new Promise((r) => setTimeout(r, 650));
      const evaluation = await cdp.send('Runtime.evaluate', {
        expression: INSPECT,
        awaitPromise: true,
        returnByValue: true,
      });
      if (evaluation?.exceptionDetails) throw new Error(String(evaluation.exceptionDetails.text ?? 'page evaluation failed'));
      const metrics = evaluation?.result?.value as UiMetrics;
      metrics.consoleErrors = [...new Set(consoleErrors)];
      metrics.pageErrors = [...new Set(pageErrors)];
      metrics.failedRequests = [...new Set(failed.map((f) => `${f.url} (${f.error})`))].filter(
        (line) => !origin || line.startsWith(origin),
      );

      const capture = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: !!input.full,
      });
      const shotPath = join(outDir, `${viewport.label}-${viewport.width}.png`);
      writeFileSync(shotPath, Buffer.from(String(capture.data), 'base64'));
      const shot: UiShot = { label: viewport.label, width: viewport.width, height: viewport.height, path: shotPath };
      shots.push(shot);
      views.push({ label: viewport.label, metrics, shot });
    }

    const issues: string[] = [];
    const warnings: string[] = [];
    const missingClasses = new Set<string>();
    for (const view of views) {
      const m = view.metrics;
      if (m.overflow > 1) issues.push(`${view.label}: horizontal overflow ${m.overflow}px`);
      if (m.consoleErrors.length) issues.push(`${view.label}: ${m.consoleErrors.length} console error${m.consoleErrors.length === 1 ? '' : 's'}`);
      if (m.pageErrors.length) issues.push(`${view.label}: ${m.pageErrors.length} uncaught exception${m.pageErrors.length === 1 ? '' : 's'}`);
      if (m.brokenImages.length) issues.push(`${view.label}: ${m.brokenImages.length} broken image${m.brokenImages.length === 1 ? '' : 's'}`);
      if (m.bodyText < 20) issues.push(`${view.label}: almost no visible text`);
      if (!m.viewportMeta) issues.push(`${view.label}: no viewport meta tag`);
      if (m.h1 === 0) issues.push(`${view.label}: no h1`);
      if (m.h1 > 1) warnings.push(`${view.label}: ${m.h1} h1 headings`);
      if (m.missingAlt) warnings.push(`${view.label}: ${m.missingAlt} image${m.missingAlt === 1 ? '' : 's'} without alt`);
      if (!m.lang) warnings.push(`${view.label}: no html lang`);
      if (m.hidden) warnings.push(`${view.label}: ${m.hidden} element${m.hidden === 1 ? '' : 's'} fully transparent`);
      if (m.sheetErrors) warnings.push(`${view.label}: ${m.sheetErrors} stylesheet${m.sheetErrors === 1 ? '' : 's'} could not be read (cross-origin)`);
      const css = new Set(m.cssClasses);
      for (const name of m.classes) {
        if (!css.has(name) && !/^(js|is-|has-)/.test(name) && !VENDOR_CLASS.test(name)) missingClasses.add(name);
      }
    }
    if (missingClasses.size) {
      issues.push(`${missingClasses.size} class${missingClasses.size === 1 ? '' : 'es'} with no CSS rule: ${[...missingClasses].slice(0, 6).join(', ')}`);
    }

    const ok = issues.length === 0;
    const line = ok
      ? `UI check passed at ${views.map((v) => `${v.metrics.clientWidth}px`).join(' and ')}`
      : `UI check failed: ${issues[0]}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ''}`;
    const uniqueWarnings = [...new Set(warnings)];
    const detail = [
      line,
      ...issues.map((issue) => `- ${issue}`),
      ...uniqueWarnings.map((warning) => `warning: ${warning}`),
      ...views.flatMap((view) => {
        const m = view.metrics;
        return [
          `${view.label} ${m.clientWidth}x${view.shot?.height ?? ''}: overflow ${m.overflow}px, text ${m.bodyText} chars, h1 ${m.h1}`,
          ...m.consoleErrors.slice(0, 4).map((error) => `  console: ${error}`),
          ...m.pageErrors.slice(0, 4).map((error) => `  exception: ${error}`),
          ...m.failedRequests.slice(0, 4).map((error) => `  failed: ${error}`),
        ];
      }),
      `screenshots: ${shots.map((shot) => relPath(root, shot.path)).join(', ')}`,
    ].join('\n');

    const result: UiCheckResult = { ok, line, detail, shots, warnings: uniqueWarnings };
    result.report = join(outDir, 'report.html');
    writeFileSync(result.report, reportHtml(result, views, uniqueWarnings), 'utf8');
    result.detail += `\nreport: ${relPath(root, result.report)}`;
    return result;
  } catch (error) {
    return {
      ok: false,
      line: `UI check failed: ${error instanceof Error ? error.message : String(error)}`,
      detail: 'The browser check could not complete. Fix the error or check the URL, then run it again.',
      shots: [],
      warnings: [],
    };
  } finally {
    close();
  }
}
