'use strict';

/* proto Engine in Electron.
   The shell is the design; the engine is real. A turn is an actual
   /api/llm/stream call, and it is written back with /api/chats/log so the
   conversation survives a restart. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* `window.desktop` is a global binding, so this local name must differ from it.
   Outside Electron the renderer still runs: point it at a local engine. */
const host = window.desktop || {
  base: async () => 'http://127.0.0.1:8799',
  pickFolder: async () => null,
  openPath: async () => ({ ok: false }),
  onOpenUrl: () => {},
};

/* Preferences live in the engine's SQLite file now, under `ui.*`, and are
   read and written through /api/ui. localStorage is only the migration source
   (and the fallback when the engine is unreachable). */
const prefs = { theme: 'dark', mode: 'code', groups: [], folders: [] };

function localJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function localString(key) {
  try {
    return localStorage.getItem(key) || null;
  } catch {
    return null;
  }
}

function dropLocal(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* blocked */
  }
}

async function savePref(name, value) {
  prefs[name] = value;
  try {
    await put(`/api/ui/${name}`, { value });
  } catch {
    /* engine offline — the value still lives in memory for this session */
  }
}

/** Read prefs from SQL; on first run, adopt whatever localStorage holds. */
async function hydratePrefs() {
  let remote = {};
  try {
    const out = await get('/api/ui');
    remote = out && out.ui ? out.ui : {};
  } catch {
    remote = {};
  }

  const take = async (name, fallback, localValue, localKey) => {
    if (remote[name] !== undefined) {
      prefs[name] = remote[name];
      if (localKey) dropLocal(localKey);
      return;
    }
    if (localValue !== null && localValue !== undefined) {
      prefs[name] = localValue;
      try {
        await put(`/api/ui/${name}`, { value: localValue });
        if (localKey) dropLocal(localKey); // moved, not copied
      } catch {
        /* stays local until the engine answers */
      }
      return;
    }
    prefs[name] = fallback;
  };

  await take('theme', 'dark', localString('tc.theme'), 'tc.theme');
  await take('mode', 'code', localString('tc.mode'), 'tc.mode');
  await take('surface', 'agent', localString('tc.surface'), 'tc.surface');
  await take('groups', [], localJSON('tc.groups'), 'tc.groups');
  await take('folders', [], localJSON('tc.folders'), 'tc.folders');
}

const MAX_TOPICS = 5;

/** The engine's modes, and the word the button shows for each. */
const MODES = [
  { id: 'code', label: 'Build', hint: 'write the change' },
  { id: 'plan', label: 'Plan', hint: 'sketch before building' },
  { id: 'explain', label: 'Explain', hint: 'walk through the code' },
  { id: 'research', label: 'Research', hint: 'sourced report' },
  { id: 'talk', label: 'Talk', hint: 'no work' },
];
const modeLabel = (id) => (MODES.find((m) => m.id === id) || MODES[0]).label;

const state = {
  base: null,
  view: 'view-start',
  folder: null,
  folderName: null,
  branch: 'main',
  projectId: null,
  workspace: null,
  model: '',
  mode: 'code',
  surface: 'agent',
  theme: 'dark',
  head: '',
  commits: [],
  folders: [],
  busy: null,
  chatId: null,
  messages: [],           // { role: 'user' | 'assistant', content }
  topics: [],
  attachments: [],
  groups: [],
  filter: '',
  outputs: new Map(),
};

/* ─────────────────────────────── engine ──────────────────────────────── */

async function get(path) {
  const res = await fetch(state.base + path);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

async function post(path, body) {
  const res = await fetch(state.base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not json */
  }
  if (!res.ok) throw new Error(json?.error || `${res.status} ${res.statusText}`);
  return json;
}

async function put(path, body) {
  const res = await fetch(state.base + path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not json */
  }
  if (!res.ok) throw new Error(json?.error || `${res.status} ${res.statusText}`);
  return json;
}

async function stream(path, body, onEvent, signal) {
  const res = await fetch(state.base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      let ev;
      try {
        ev = JSON.parse(data);
      } catch {
        continue;
      }
      onEvent(ev);
    }
  }
}

/* ──────────────────────────────── views ──────────────────────────────── */

const SUN = () => icon('sun-light', 15);
const MOON = () => icon('half-moon', 15);

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const btn = $('#theme-btn');
  if (btn) {
    btn.replaceChildren(state.theme === 'light' ? MOON() : SUN());
    btn.title = state.theme === 'light' ? 'Switch to dark' : 'Switch to light';
  }
}

function show(viewId) {
  state.view = viewId;
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === viewId));
  $$('.row').forEach((r) => r.classList.toggle('on', r.dataset.view === viewId));
  if (viewId === 'view-outputs') renderOutputs();
  if (typeof insp !== 'undefined' && insp.open) requestAnimationFrame(() => openInspector());
  if (typeof pending !== 'undefined') renderAsk();
  if (viewId === 'view-skills') void renderSkills();
  if (viewId === 'view-chat') scrollTerm();
  const p = $('#' + viewId + ' .prompt');
  if (p) setTimeout(() => p.focus(), 0);
}

$$('.row[data-view]').forEach((r) => r.addEventListener('click', () => show(r.dataset.view)));
$$('.surface-tab').forEach((tab) => {
  tab.addEventListener('click', () => setSurface(tab.dataset.surface));
});

function setSurface(next) {
  state.surface = next === 'chat' ? 'chat' : 'agent';
  void savePref('surface', state.surface);
  $$('.surface-tab').forEach((t) => {
    const on = t.dataset.surface === state.surface;
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  syncComposers();
}

$('#new-chat').addEventListener('click', newChat);
$('#new-topic').addEventListener('click', newFolder);

// the funnel turns the Topics label into a filter field
$('#topic-filter').addEventListener('click', () => {
  const head = $('.sec-head');
  const label = $('.t', head);
  if (!label) return;
  const input = document.createElement('input');
  input.className = 'topic-filter';
  input.placeholder = 'Filter chats…';
  input.value = state.filter;
  label.replaceWith(input);
  input.focus();

  input.addEventListener('input', () => {
    state.filter = input.value;
    renderTopics();
  });
  const close = () => {
    state.filter = '';
    const span = document.createElement('span');
    span.className = 't';
    span.textContent = 'Topics';
    input.replaceWith(span);
    renderTopics();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', close);
});

/* ──────────────────────────────── skills ──────────────────────────────── */

async function renderSkills() {
  const box = $('#skill-list');
  box.textContent = '';
  const loading = document.createElement('div');
  loading.className = 'skill-empty';
  loading.textContent = 'Reading skills…';
  box.appendChild(loading);

  try {
    const out = await get('/api/skills');
    const skills = Array.isArray(out?.skills) ? out.skills : [];
    box.textContent = '';
    if (!skills.length) {
      const e = document.createElement('div');
      e.className = 'skill-empty';
      e.textContent = 'No skills installed. Drop a skill folder into the project\u2019s skills directory.';
      box.appendChild(e);
      return;
    }
    for (const sk of skills) {
      const row = document.createElement('div');
      row.className = 'skill';
      const name = document.createElement('div');
      name.className = 'skill-name';
      name.textContent = sk.name || 'skill';
      const desc = document.createElement('div');
      desc.className = 'skill-desc';
      desc.textContent = sk.description || '';
      row.append(name, desc);
      if (Array.isArray(sk.triggers) && sk.triggers.length) {
        const trig = document.createElement('div');
        trig.className = 'skill-triggers';
        trig.textContent = sk.triggers.join(', ');
        row.appendChild(trig);
      }
      box.appendChild(row);
    }
  } catch (err) {
    box.textContent = '';
    const e = document.createElement('div');
    e.className = 'skill-empty';
    e.textContent = 'Could not read skills: ' + err.message;
    box.appendChild(e);
  }
}
$('#theme-btn').addEventListener('click', () => {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  void savePref('theme', state.theme);
  applyTheme();
  const charts = $$('.diagram-svg');
  if (charts.length) {
    // re-render from the stored sources after a theme flip
    void reThemeDiagrams();
  }
});

$('#toggle-side').addEventListener('click', () => {
  const side = $('.side');
  const hidden = side.style.display !== 'none';
  side.style.display = hidden ? 'none' : '';
  // the toggle lives inside the sidebar, so hiding it must leave a way back
  let restore = $('#side-restore');
  if (hidden && !restore) {
    restore = document.createElement('button');
    restore.id = 'side-restore';
    restore.className = 'side-restore no-drag';
    restore.title = 'Show the sidebar';
    restore.replaceChildren(icon('sidebar-expand', 15));
    restore.addEventListener('click', () => $('#toggle-side').click());
    document.body.appendChild(restore);
  } else if (!hidden && restore) {
    restore.remove();
  }
});

/* ─────────────────────── Ctrl+B: the inspector ───────────────────────── */

const PAGE_TITLES = ['Context', 'Tools', 'Subagents'];
const PAGE_TALL = [false, false, true]; // subagents gets twice the height
const insp = { open: false, page: 0, cache: {} };

function inspShell() {
  // the panel lives in whichever composer row is on screen
  return document.querySelector(`.view.on .insp-shell`) || document.querySelector('.insp-shell');
}

function ensureInspector() {
  const shell = inspShell();
  if (!shell) return null;
  let card = shell.querySelector('.insp');
  if (card) return card;

  shell.innerHTML = `
    <div class="insp">
      <div class="insp-body"></div>
      <div class="insp-foot">
        <button class="insp-arrow" data-insp="prev" aria-label="Previous page">
          <span data-icon="nav-arrow-left" data-size="13"></span>
        </button>
        <span class="insp-count">${insp.page + 1} / ${PAGE_TITLES.length}</span>
        <button class="insp-arrow" data-insp="next" aria-label="Next page">
          <span data-icon="nav-arrow-right" data-size="13"></span>
        </button>
      </div>
    </div>`;

  hydrateIcons(shell);

  card = shell.querySelector('.insp');
  card.querySelector('[data-insp="prev"]').addEventListener('click', () => setPage(insp.page - 1));
  card.querySelector('[data-insp="next"]').addEventListener('click', () => setPage(insp.page + 1));
  return card;
}

async function inspData(key, path) {
  if (insp.cache[key] && Date.now() - insp.cache[key].at < 15_000) return insp.cache[key].value;
  const value = await get(path);
  insp.cache[key] = { at: Date.now(), value };
  return value;
}

/** A donut of the context, with the share used in the middle. */
function donut(parts, pct) {
  const wrap = document.createElement('div');
  wrap.className = 'donut';

  const size = 92;
  const r = 34;
  const stroke = 12;
  const circ = 2 * Math.PI * r;
  const total = parts.reduce((n, p) => n + p.n, 0) || 1;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));

  const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  for (const [k, v] of Object.entries({
    cx: size / 2, cy: size / 2, r, fill: 'none',
    stroke: 'var(--glass-2)', 'stroke-width': stroke,
  })) track.setAttribute(k, v);
  svg.appendChild(track);

  let offset = 0;
  for (const part of parts) {
    if (!part.n) continue;
    const len = (part.n / total) * circ;
    const arc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, v] of Object.entries({
      cx: size / 2, cy: size / 2, r, fill: 'none',
      stroke: part.color,
      'stroke-width': stroke,
      'stroke-linecap': 'butt',
      'stroke-dasharray': `${Math.max(0.5, len - 1.5)} ${circ - Math.max(0.5, len - 1.5)}`,
      'stroke-dashoffset': String(-offset),
    })) arc.setAttribute(k, v);
    svg.appendChild(arc);
    offset += len;
  }

  const pctEl = document.createElement('div');
  pctEl.className = 'pct';
  pctEl.textContent = `${Math.round(pct)}`;
  const small = document.createElement('small');
  small.textContent = '%';
  pctEl.appendChild(small);

  wrap.append(svg, pctEl);
  return wrap;
}

function legendOf(parts) {
  const box = document.createElement('div');
  box.className = 'legend';
  for (const part of parts) {
    const row = document.createElement('div');
    row.className = 'leg';
    const dot = document.createElement('i');
    dot.style.background = part.color;
    const name = document.createElement('span');
    name.textContent = part.label;
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = part.n.toLocaleString();
    row.append(dot, name, n);
    box.appendChild(row);
  }
  return box;
}

function inspLine(k, v, dim) {
  const row = document.createElement('div');
  row.className = 'insp-line';
  const a = document.createElement('span');
  a.className = 'k';
  a.textContent = k;
  const b = document.createElement('span');
  b.className = 'v' + (dim ? ' dim' : '');
  b.textContent = v;
  row.append(a, b);
  return row;
}

function pageContext() {
  const out = [];
  const u = state.usage || null;
  const s = u && u.context && u.context.sections ? u.context.sections : null;
  const used = u && u.context ? u.context.total : u ? u.total || 0 : 0;
  const total = state.contextLength || 0;
  const pct = total ? (used / total) * 100 : 0;

  const parts = s
    ? [
        { label: 'system', n: s.system, color: '#7d8b9d' },
        { label: 'base', n: s.base, color: '#a6e8ff' },
        { label: 'history', n: s.history, color: '#b7f0c8' },
        { label: 'tools', n: s.tools, color: '#c3b8ff' },
      ]
    : [];

  const head = document.createElement('div');
  head.className = 'donut-wrap';
  if (parts.length) head.append(donut(parts, pct), legendOf(parts));
  else head.append(donut([], pct));

  out.push(head);
  out.push(inspLine('tokens', `${Math.round(used).toLocaleString()} / ${total ? Math.round(total).toLocaleString() : '—'}`));
  out.push(inspLine('model', state.model || '—', true));
  out.push(inspLine('check', state.verify ? (state.verify.ok ? 'verified' : state.verify.required || 'unverified') : 'not run', !state.verify?.ok));
  return out;
}

async function pageTools() {
  const out = [];
  let mcp = 'none';
  let mcps = 0;
  try {
    const data = await inspData('mcps', '/api/mcps');
    const servers = (data.servers || []).filter((x) => x.enabled !== false);
    const live = servers.filter((x) => x.connected);
    mcps = live.reduce((n, x) => n + (x.toolCount || 0), 0);
    mcp = live.length ? `${live.length} servers, ${mcps} tools` : servers.length ? 'connected, no tools' : 'none configured';
  } catch {
    mcp = 'engine offline';
  }
  out.push(inspLine('MCP', mcp));

  try {
    const lsp = await inspData('lsp', '/api/lsp');
    const servers = lsp.servers || [];
    const ready = servers.filter((x) => x.installed).length;
    out.push(inspLine('language servers', servers.length ? `${ready} ready, ${servers.length - ready} missing` : 'none'));
  } catch {
    out.push(inspLine('language servers', 'engine offline'));
  }

  try {
    const dap = await inspData('dap', '/api/dap');
    const adapters = dap.adapters || [];
    const ready = adapters.filter((x) => x.installed).length;
    out.push(inspLine('debug adapters', adapters.length ? `${ready} ready, ${adapters.length - ready} missing` : 'none'));
  } catch {
    out.push(inspLine('debug adapters', 'engine offline'));
  }

  return out;
}

async function pageAgents() {
  try {
    const data = await inspData('agents', '/api/subagents');
    const agents = data.agents || [];
    if (!agents.length) {
      const e = document.createElement('div');
      e.className = 'insp-empty';
      e.textContent = 'No subagents running.';
      return [e];
    }
    return agents.map((a) => inspLine(a.name || 'agent', a.status || '', a.status !== 'running'));
  } catch {
    const e = document.createElement('div');
    e.className = 'insp-empty';
    e.textContent = 'Engine offline.';
    return [e];
  }
}

async function renderPanel() {
  const card = ensureInspector();
  if (!card) return;
  card.classList.toggle('tall', PAGE_TALL[insp.page]);
  const body = card.querySelector('.insp-body');
  body.textContent = '';

  const nodes = insp.page === 0 ? pageContext() : insp.page === 1 ? await pageTools() : await pageAgents();
  body.append(...nodes);

  const count = card.querySelector('.insp-count');
  if (count) count.textContent = `${insp.page + 1} / ${PAGE_TITLES.length}`;
  card.querySelector('[data-insp="prev"]').disabled = insp.page === 0;
  card.querySelector('[data-insp="next"]').disabled = insp.page === PAGE_TITLES.length - 1;
}

function openInspector() {
  insp.open = true;
  // put the panel in the row of the view that is actually on screen
  document.querySelectorAll('.insp-shell').forEach((shell) => {
    const row = shell.closest('.view');
    if (row) shell.innerHTML = '';
  });
  ensureInspector();
  void renderPanel();
  requestAnimationFrame(() => inspShell()?.classList.add('open'));
}

function closeInspector() {
  insp.open = false;
  document.querySelectorAll('.insp-shell.open').forEach((el) => el.classList.remove('open'));
}

function toggleInspector() {
  if (insp.open) closeInspector();
  else openInspector();
}

function setPage(n) {
  insp.page = Math.max(0, Math.min(PAGE_TITLES.length - 1, n));
  void renderPanel();
}

function wireInspector() {
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
      const el = e.target;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      e.preventDefault();
      toggleInspector();
    }
  });
  // the panel belongs to the view on screen; moving views moves it
}

/* ───────────────────────── the in-app browser ────────────────────────── */

const panel = {
  el: null,
  slot: null,
  url: null,
  open: false,
};

function browserRect() {
  if (!panel.slot) return null;
  const r = panel.slot.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
}

async function openBrowser(url) {
  if (!host.browser) return;
  panel.el.hidden = false;
  panel.open = true;
  panel.url.value = url;

  // let layout settle so the slot has its real rectangle
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const rect = browserRect();
  await host.browser.open(url, rect);
}

function closeBrowser() {
  if (!panel.open) return;
  panel.open = false;
  panel.el.hidden = true;
  if (host.browser) void host.browser.close();
}

function wireBrowser() {
  panel.el = $('#browser-panel');
  panel.slot = $('#browser-slot');
  panel.url = $('#bp-url');
  if (!panel.el) return;

  $('#bp-back').addEventListener('click', () => host.browser && host.browser.action('back'));
  $('#bp-fwd').addEventListener('click', () => host.browser && host.browser.action('forward'));
  $('#bp-reload').addEventListener('click', () => host.browser && host.browser.action('reload'));
  $('#bp-external').addEventListener('click', () => host.browser && host.browser.action('open-external'));
  $('#bp-close').addEventListener('click', closeBrowser);

  panel.url.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    let value = panel.url.value.trim();
    if (!value) return;
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
    if (host.browser) void host.browser.navigate(value);
  });

  // keep the native view glued to the slot
  const sync = () => {
    if (!panel.open || !host.browser) return;
    const rect = browserRect();
    if (rect) void host.browser.bounds(rect);
  };
  new ResizeObserver(sync).observe(panel.slot);
  window.addEventListener('resize', sync);
  setInterval(sync, 500);

  if (host.onOpenUrl) host.onOpenUrl((url) => void openBrowser(url));

  if (host.browser && host.browser.onState) {
    host.browser.onState((st) => {
      if (!st) return;
      if (typeof st.url === 'string' && !panel.url.matches(':focus')) panel.url.value = st.url;
      $('#bp-back').disabled = !st.canGoBack;
      $('#bp-fwd').disabled = !st.canGoForward;
    });
  }

  // links in the transcript open here instead of leaving the app
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) return; // keep the escape hatch
    e.preventDefault();
    void openBrowser(href);
  });
}

/* ───────────────────────── asking, in the prompt bar ─────────────────── */

/** One pending decision at a time; the composer stands aside until it is made. */
let pending = null;

function askLayer(slot) {
  let layer = slot.querySelector('.ask-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'ask-layer';
    layer.hidden = true;
    slot.appendChild(layer);
  }
  return layer;
}

function renderAsk() {
  eachComposer((slot) => {
    const layer = askLayer(slot);
    slot.classList.toggle('asking', !!pending);
    if (!pending) {
      layer.hidden = true;
      layer.textContent = '';
    }
  });
  if (!pending) return;

  for (const slot of $$('.composer-slot')) {
    if (!slot.closest('.view.on')) continue;
    const layer = askLayer(slot);
    layer.hidden = false;
    layer.textContent = '';
    layer.appendChild(pending.kind === 'question' ? questionCard() : permissionCard());
  }
}

let keyHandler = null;

/** Questions take A/B/C while they are on screen. */
function questionKeys(e) {
  if (!pending || pending.kind !== 'question') return;
  const el = e.target;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
  const q = pending.set.questions[pending.index];
  const options = Array.isArray(q.options) ? q.options : [];
  const i = e.key.toUpperCase().charCodeAt(0) - 65;
  if (i >= 0 && i < options.length) {
    e.preventDefault();
    pending.answers[q.id] = options[i];
    pending.custom = false;
    renderAsk();
    return;
  }
  if (e.key === 'Enter') {
    const has = String(pending.answers[q.id] ?? '').trim();
    if (has) {
      e.preventDefault();
      void submitAnswer();
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (!pending) return;
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (pending.kind === 'permission') keyHandler?.(e);
  else questionKeys(e);
});

/* questions ------------------------------------------------------------- */

function questionCard() {
  const set = pending.set;
  const q = set.questions[pending.index];
  const card = document.createElement('div');
  card.className = 'q-card';

  const head = document.createElement('div');
  head.className = 'q-head';
  const kicker = document.createElement('span');
  kicker.className = 'q-kicker';
  kicker.textContent = set.questions.length > 1 ? `Question ${pending.index + 1} of ${set.questions.length}` : 'A question';
  const bar = document.createElement('div');
  bar.className = 'q-progress';
  const fill = document.createElement('i');
  fill.style.width = `${((pending.index + 1) / set.questions.length) * 100}%`;
  bar.appendChild(fill);
  const cancel = document.createElement('button');
  cancel.className = 'q-cancel';
  cancel.type = 'button';
  cancel.title = 'Cancel this turn';
  cancel.textContent = '✕';
  cancel.addEventListener('click', () => {
    void post('/api/llm/answer', { id: set.id, answers: {} }).catch(() => {});
    pending = null;
    renderAsk();
  });
  head.append(kicker, bar, cancel);

  const question = document.createElement('div');
  question.className = 'q-question';
  question.textContent = q.question;

  card.append(head, question);

  const options = Array.isArray(q.options) ? q.options : [];
  const saved = pending.answers[q.id] ?? '';
  const custom = options.length === 0 || (!!saved && !options.includes(saved));

  if (options.length) {
    const list = document.createElement('div');
    list.className = 'q-options';
    options.forEach((option, i) => {
      const b = document.createElement('button');
      b.className = 'q-option' + (!custom && saved === option ? ' on' : '');
      b.type = 'button';
      const key = document.createElement('span');
      key.className = 'q-key';
      key.textContent = String.fromCharCode(65 + i);
      const text = document.createElement('span');
      text.textContent = option;
      b.append(key, text);
      if (!custom && saved === option) {
        const tick = document.createElement('span');
        tick.className = 'q-check';
        tick.textContent = '✓';
        b.appendChild(tick);
      }
      b.addEventListener('click', () => {
        pending.answers[q.id] = option;
        pending.draft = '';
        renderAsk();
      });
      list.appendChild(b);
    });

    const other = document.createElement('button');
    other.className = 'q-option' + (custom ? ' on' : '');
    other.type = 'button';
    const dot = document.createElement('span');
    dot.className = 'q-key';
    dot.textContent = '…';
    const label = document.createElement('span');
    label.textContent = 'Something else';
    other.append(dot, label);
    other.addEventListener('click', () => {
      pending.answers[q.id] = '';
      pending.draft = '';
      pending.custom = true;
      renderAsk();
      document.querySelector('.view.on .q-input')?.focus();
    });
    list.appendChild(other);
    card.appendChild(list);
  }

  if (custom || pending.custom) {
    const input = document.createElement('input');
    input.className = 'q-input';
    input.placeholder = 'Type your answer…';
    input.value = pending.draft || saved;
    input.addEventListener('input', () => {
      pending.draft = input.value;
      pending.answers[q.id] = input.value;
      const go = document.querySelector('.view.on .q-go');
      if (go) go.disabled = !input.value.trim();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim()) void submitAnswer();
    });
    card.appendChild(input);
    setTimeout(() => input.focus(), 0);
  }

  if (pending.error) {
    const err = document.createElement('div');
    err.className = 'q-error';
    err.textContent = pending.error;
    card.appendChild(err);
  }

  const foot = document.createElement('div');
  foot.className = 'q-foot';
  if (pending.index > 0) {
    const back = document.createElement('button');
    back.className = 'q-back';
    back.type = 'button';
    back.textContent = 'Back';
    back.addEventListener('click', () => {
      pending.index -= 1;
      pending.custom = false;
      renderAsk();
    });
    foot.appendChild(back);
  } else {
    foot.appendChild(document.createElement('span'));
  }

  const go = document.createElement('button');
  go.className = 'q-go';
  go.type = 'button';
  go.textContent = pending.index === set.questions.length - 1 ? 'Continue' : 'Next';
  go.disabled = !String(pending.answers[q.id] ?? '').trim();
  go.addEventListener('click', () => void submitAnswer());
  foot.appendChild(go);
  card.appendChild(foot);

  return card;
}

async function submitAnswer() {
  const set = pending.set;
  const q = set.questions[pending.index];
  if (!String(pending.answers[q.id] ?? '').trim()) return;
  if (pending.index < set.questions.length - 1) {
    pending.index += 1;
    pending.custom = false;
    renderAsk();
    return;
  }
  const id = set.id;
  const answers = { ...pending.answers };
  pending = null;
  renderAsk();
  try {
    await post('/api/llm/answer', { id, answers });
  } catch (err) {
    term().appendChild(line('t-err', '✕ ' + err.message));
  }
}

/* permissions ----------------------------------------------------------- */

function permissionCard() {
  const ask = pending.ask;
  const card = document.createElement('div');
  card.className = 'q-card';

  const title = document.createElement('p');
  title.className = 'p-title';
  title.textContent = 'proto Engine is asking to use a tool.';

  const tool = document.createElement('div');
  tool.className = 'p-tool';
  const name = document.createElement('span');
  name.className = 'p-name';
  name.textContent = ask.title || ask.tool || 'Tool';
  tool.appendChild(name);
  if (ask.hint) {
    const hint = document.createElement('span');
    hint.className = 'p-hint';
    hint.textContent = ask.hint;
    tool.appendChild(hint);
  }

  const detail = document.createElement('pre');
  detail.className = 'p-detail';
  detail.textContent = String(ask.detail || '').slice(0, 1200);

  const actions = document.createElement('div');
  actions.className = 'p-actions';
  const decide = (decision) => {
    const id = ask.id;
    pending = null;
    renderAsk();
    try {
      void post('/api/llm/permission', { id, decision }).catch(() => {});
    } catch {
      /* ignore */
    }
  };
  for (const [label, decision, cls] of [
    ['Allow', 'allow', 'p-allow'],
    ['Always allow', 'always', ''],
    ['Deny', 'deny', 'p-deny'],
  ]) {
    const b = document.createElement('button');
    b.className = `p-btn ${cls}`.trim();
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => decide(decision));
    actions.appendChild(b);
  }
  const keys = document.createElement('span');
  keys.className = 'p-keys';
  keys.textContent = 'A / W / D';
  actions.appendChild(keys);

  card.append(title, tool, detail, actions);

  // a / w / d, enter to allow, escape to deny — unless you are typing
  keyHandler = (e) => {
    if (!pending || pending.kind !== 'permission') return;
    const el = e.target;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    const key = e.key.toLowerCase();
    if (key === 'enter' || key === 'a') {
      e.preventDefault();
      decide('allow');
    } else if (key === 'w') {
      e.preventDefault();
      decide('always');
    } else if (key === 'd' || key === 'escape') {
      e.preventDefault();
      decide('deny');
    }
  };
  return card;
}

/* ───────────────────────────── attachments ───────────────────────────── */

const MAX_ATTACH = 6;
const MAX_BYTES = 4 * 1024 * 1024;

/** The card is the picture; the filename sits inside it, along the bottom. */
function attachCard(file, onRemove) {
  const card = document.createElement('div');
  card.className = 'attach';
  card.title = file.name;

  const img = document.createElement('img');
  img.src = file.dataUrl;
  img.alt = file.name;
  img.decoding = 'async';

  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = file.name;

  card.append(img, name);

  if (onRemove) {
    const x = document.createElement('button');
    x.className = 'x';
    x.type = 'button';
    x.textContent = '✕';
    x.setAttribute('aria-label', `Remove ${file.name}`);
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      onRemove();
    });
    card.appendChild(x);
  }
  return card;
}

function renderAttachments() {
  eachComposer((slot) => {
    const strip = $('.attach-strip', slot);
    if (!strip) return;
    strip.textContent = '';
    strip.hidden = state.attachments.length === 0;
    state.attachments.forEach((file, i) => {
      strip.appendChild(
        attachCard(file, () => {
          state.attachments.splice(i, 1);
          renderAttachments();
        }),
      );
    });
  });
}

function readFile(file) {
  return new Promise((resolve) => {
    if (!/^image\//.test(file.type) || file.size > MAX_BYTES) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, dataUrl: String(reader.result) });
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

async function addFiles(list) {
  const room = MAX_ATTACH - state.attachments.length;
  const picked = [...list].slice(0, Math.max(0, room));
  const read = await Promise.all(picked.map(readFile));
  state.attachments.push(...read.filter(Boolean));
  renderAttachments();
}

/* ──────────────────────────────── menus ──────────────────────────────── */

let menuEl = null;

function closeMenu() {
  if (menuEl) {
    menuEl.remove();
    menuEl = null;
  }
}

function openMenu(anchor, items, title) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.setAttribute('role', 'menu');

  if (title) {
    const t = document.createElement('div');
    t.className = 'menu-title';
    t.textContent = title;
    m.appendChild(t);
  }

  for (const item of items) {
    if (item.sep) {
      const sep = document.createElement('div');
      sep.className = 'menu-sep';
      m.appendChild(sep);
      continue;
    }
    const b = document.createElement('button');
    b.className = 'menu-item' + (item.on ? ' on' : '');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    if (item.icon) b.appendChild(item.icon);
    const label = document.createElement('span');
    label.className = 'menu-label';
    label.textContent = item.label;
    b.appendChild(label);
    if (item.hint) {
      const h = document.createElement('span');
      h.className = 'menu-hint';
      h.textContent = item.hint;
      b.appendChild(h);
    }
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenu();
      item.run();
    });
    m.appendChild(b);
  }

  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth;
  const h = m.offsetHeight;
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 10));
  let top = r.top - h - 8;
  if (top < 8) top = r.bottom + 8;
  m.style.left = left + 'px';
  m.style.top = top + 'px';
  menuEl = m;
}

document.addEventListener('click', (e) => {
  if (menuEl && !menuEl.contains(e.target)) closeMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenu();
});

/* ────────────────────────────── the composer ─────────────────────────── */

$$('.composer-slot').forEach((slot) => {
  slot.appendChild($('#tpl-composer').content.cloneNode(true));
});

function eachComposer(fn) {
  $$('.composer-slot').forEach(fn);
}

eachComposer((slot) => {
  const prompt = $('.prompt', slot);
  const send = $('.send', slot);

  const grow = () => {
    prompt.style.height = 'auto';
    prompt.style.height = Math.min(prompt.scrollHeight, 180) + 'px';
  };
  prompt.addEventListener('input', grow);

  prompt.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit(prompt.value);
      prompt.value = '';
      grow();
    }
  });

  send.addEventListener('click', () => {
    if (state.busy) {
      state.busy.abort();
      return;
    }
    submit(prompt.value);
    prompt.value = '';
    grow();
  });

  const addBtn = $('.icon-btn', slot);
  const fileInput = $('.attach-input', slot);
  if (addBtn && fileInput) {
    addBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      void addFiles(fileInput.files || []);
      fileInput.value = '';
    });
  }

  $('[data-pick]', slot).addEventListener('click', (e) => {
    e.stopPropagation();
    openFolderMenu(e.currentTarget);
  });

  $('[data-mode]', slot).addEventListener('click', (e) => {
    e.stopPropagation();
    openModeMenu(e.currentTarget);
  });

  $('[data-branch]', slot).addEventListener('click', (e) => {
    e.stopPropagation();
    openGitMenu(e.currentTarget);
  });

  $('[data-head]', slot).addEventListener('click', (e) => {
    e.stopPropagation();
    openGitMenu(e.currentTarget);
  });
});

function openModeMenu(anchor) {
  if (state.surface === 'chat') return;
  openMenu(
    anchor,
    MODES.map((m) => ({
      label: m.label,
      hint: m.id === state.mode ? undefined : m.hint,
      on: m.id === state.mode,
      run: () => {
        state.mode = m.id;
        void savePref('mode', m.id);
        syncComposers();
      },
    })),
    'Mode',
  );
}

function openFolderMenu(anchor) {
  const items = [
    {
      label: 'Choose folder…',
      run: () => void pickFolder(),
    },
  ];
  if (state.folders.length) items.push({ sep: true });
  for (const f of state.folders.slice(0, 5)) {
    items.push({
      label: f.name,
      hint: f.path.replace(/^\/Users\/[^/]+/, '~'),
      on: f.path === state.folder,
      run: () => void openFolder(f.path),
    });
  }
  openMenu(anchor, items, 'Workspace');
}

function openGitMenu(anchor) {
  if (!state.projectId) {
    openMenu(anchor, [{ label: 'No folder open', run: () => {} }], 'Repository');
    return;
  }
  const items = [
    {
      label: state.branch || 'detached',
      hint: 'branch',
      run: () => void refreshGit(),
    },
    { sep: true },
  ];
  if (!state.commits.length) items.push({ label: 'No commits yet', run: () => {} });
  for (const c of state.commits.slice(0, 6)) {
    items.push({
      label: c.subject || '(no message)',
      hint: c.short || c.hash?.slice(0, 7),
      on: (c.short || '') === state.head,
      run: () => void refreshGit(),
    });
  }
  openMenu(anchor, items, 'Repository');
}

function syncComposers() {
  eachComposer((slot) => {
    $('[data-folder]', slot).textContent = state.folderName || 'Select folder';
    $('[data-branch-name]', slot).textContent = state.branch || 'main';
    const chat = state.surface === 'chat';
    $('[data-mode-label]', slot).textContent = chat ? 'Chat' : modeLabel(state.mode);
    slot.classList.toggle('chat-mode', chat);
    const modeBtn = $('[data-mode]', slot);
    modeBtn.hidden = chat;
    modeBtn.title = '';
    // the hammer is a build tool; chat gets a bubble
    const icon = modeBtn.querySelector('svg');
    if (icon) {
      icon.innerHTML = chat
        ? '<path d="M3.2 4.6h17.6v12.8H9.6L4.4 21V17.4H3.2V4.6Z"/>'
        : '<path d="M12 8.5L3.12132 17.3787C2.72349 17.7765 2.5 18.3161 2.5 18.8787C2.5 20.0503 3.44975 21 4.62132 21C5.18393 21 5.72349 20.7765 6.12132 20.3787L15 11.5"/><path d="M16.1207 5.03693L20.3682 9.3197C21.014 9.97093 21.3369 10.2966 21.4435 10.6774C21.5188 10.9467 21.5188 11.2317 21.4435 11.501C21.3369 11.8819 21.014 12.2075 20.3682 12.8587C19.7223 13.51 19.3994 13.8356 19.0216 13.943C18.7546 14.019 18.4719 14.019 18.2048 13.943C17.8271 13.8356 17.5042 13.51 16.8583 12.8587L10.0245 5.96802C8.99015 4.92507 8.47297 4.40359 8.50109 3.94831C8.51495 3.7239 8.60259 3.51054 8.75017 3.34197C9.04956 3 9.78095 3 11.2437 3C12.4209 3 13.0095 3 13.5574 3.16035C13.8406 3.24325 14.1139 3.3574 14.3723 3.50071C14.8721 3.77792 15.2883 4.19759 16.1207 5.03693Z"/>';
    }
    const prompt = $('.prompt', slot);
    prompt.placeholder = chat ? 'Ask anything…' : 'Ask proto Engine to build something…';
    $('[data-model]', slot).textContent = state.model || '—';

    const head = $('[data-head]', slot);
    head.style.display = state.head ? '' : 'none';
    $('[data-head-name]', slot).textContent = state.head || '';
  });
}

/** Read the branch and the head commit back from the repository. */
async function refreshGit() {
  if (!state.projectId) return;
  try {
    const git = await get(`/api/projects/${encodeURIComponent(state.projectId)}/git?limit=8`);
    state.branch = git.branch || state.branch;
    state.commits = Array.isArray(git.commits) ? git.commits : [];
    state.head = state.commits[0]?.short || '';
    syncComposers();
  } catch {
    /* not a repo, or the engine is busy */
  }
}

function setBusy(busy) {
  eachComposer((slot) => {
    const b = $('.send', slot);
    b.classList.toggle('stop', !!busy);
    $('svg path', b).setAttribute('d', busy ? 'M5.6 5.6h4.8v4.8H5.6z' : 'M8 12.6V3.6M4 7.4 8 3.4l4 4');
  });
}

/* ─────────────────────────────── folder ──────────────────────────────── */

function rememberFolder(name, path) {
  if (!path) return;
  state.folders = [{ name, path }, ...state.folders.filter((f) => f.path !== path)].slice(0, 6);
  void savePref('folders', state.folders);
}

async function pickFolder() {
  const path = await host.pickFolder();
  if (path) await openFolder(path);
}

async function openFolder(path) {
  try {
    const out = await post('/api/projects/open', { path });
    const opened = out.opened || {};
    state.folder = opened.root || path;
    state.folderName = opened.name || path.split('/').pop() || path;
    state.branch = opened.branch || '';
    state.projectId = out.project?.id || null;

    rememberFolder(state.folderName, state.folder);
    state.head = out.opened?.head || '';
    syncComposers();
    await Promise.all([loadTopics(), refreshGit()]);
  } catch (err) {
    term().appendChild(line('t-err', '✕ ' + err.message));
    show('view-chat');
  }
}

/* ──────────────────────────────── topics ─────────────────────────────── */

async function loadTopics() {
  try {
    const data = state.projectId
      ? await get(`/api/projects/${encodeURIComponent(state.projectId)}/chats`)
      : await get(`/api/chats?limit=${MAX_TOPICS}`);
    const list = (data?.chats || []).slice(0, MAX_TOPICS);
    state.topics = list;
    renderTopics();
  } catch {
    state.topics = [];
    renderTopics();
  }
}

const GROUP_COLORS = [
  { hex: '#e89583', name: 'Coral' },
  { hex: '#e8c07a', name: 'Sand' },
  { hex: '#b7f0c8', name: 'Mint' },
  { hex: '#a6e8ff', name: 'Sky' },
  { hex: '#c3b8ff', name: 'Lilac' },
  { hex: '#f0a6c8', name: 'Rose' },
];

function saveGroups() {
  void savePref('groups', state.groups);
}

function newFolder() {
  const g = {
    id: 'g' + Date.now().toString(36),
    name: 'New folder',
    color: GROUP_COLORS[state.groups.length % GROUP_COLORS.length].hex,
    open: true,
    chats: [],
  };
  state.groups.unshift(g);
  saveGroups();
  renderTopics();
  startRename(g.id);
}

function startRename(id) {
  const row = document.querySelector(`.group[data-id="${id}"]`);
  const nameEl = row && row.querySelector('.gname');
  if (!nameEl) return;
  const input = document.createElement('input');
  input.className = 'ginput';
  input.value = nameEl.textContent;
  input.setAttribute('aria-label', 'Folder name');
  nameEl.replaceWith(input);
  input.focus();
  input.select();

  const commit = () => {
    const g = state.groups.find((x) => x.id === id);
    if (g) {
      const next = input.value.trim();
      g.name = next || g.name;
      saveGroups();
    }
    renderTopics();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit();
    if (e.key === 'Escape') renderTopics();
  });
  input.addEventListener('blur', commit);
  input.addEventListener('click', (e) => e.stopPropagation());
}

function openGroupMenu(anchor, group) {
  const dot = (color) => {
    const i = document.createElement('i');
    i.className = 'swatch';
    i.style.background = color;
    return i;
  };
  const items = [
    { label: 'Rename', run: () => startRename(group.id) },
    { sep: true },
    ...GROUP_COLORS.map(({ hex, name }) => ({
      label: name,
      icon: dot(hex),
      on: group.color === hex,
      run: () => {
        group.color = hex;
        saveGroups();
        renderTopics();
      },
    })),
    { sep: true },
    {
      label: 'Delete folder',
      run: () => {
        state.groups = state.groups.filter((g) => g.id !== group.id);
        saveGroups();
        renderTopics();
      },
    },
  ];
  openMenu(anchor, items, 'Folder');
}

/** A chat row: title and age, then the folder it lives in. Draggable. */
function topicRow(t, child) {
  const b = document.createElement('button');
  b.className = 'topic' + (child ? ' child' : '') + (t.id === state.chatId ? ' on' : '');
  b.title = t.title || 'Chat';
  b.draggable = true;

  const nm = document.createElement('span');
  nm.className = 'nm';
  nm.textContent = t.title || 'Chat';

  const em = document.createElement('em');
  em.textContent = ago(t.updated_at || t.created_at || Date.now());

  const where = document.createElement('span');
  where.className = 'where';
  const team = window.agentGroup?.clusterFor(t.id);
  const folder = icon('folder', 11);
  const name = document.createElement('span');
  name.textContent = t.project || state.folderName || 'workspace';
  if (team) where.append(team);
  where.append(folder, name);

  b.append(nm, em, where);
  b.addEventListener('click', () => openTopic(t.id));
  b.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', t.id);
    e.dataTransfer.effectAllowed = 'move';
    b.classList.add('dragging');
  });
  b.addEventListener('dragend', () => b.classList.remove('dragging'));
  return b;
}

function groupRow(g) {
  const wrap = document.createElement('div');
  wrap.className = 'group-wrap';

  const row = document.createElement('div');
  row.className = 'group';
  row.dataset.id = g.id;
  row.setAttribute('role', 'button');
  row.tabIndex = 0;

  const caret = icon('nav-arrow-down', 10, 'gcaret' + (g.open ? ' open' : ''));

  const dot = document.createElement('i');
  dot.className = 'gdot';
  dot.style.background = g.color;

  const name = document.createElement('span');
  name.className = 'gname';
  name.textContent = g.name;

  const count = document.createElement('span');
  count.className = 'gcount';
  count.textContent = g.chats.length ? String(g.chats.length) : '';

  const more = document.createElement('button');
  more.className = 'gmore';
  more.type = 'button';
  more.title = 'Rename, colour, delete';
  more.replaceChildren(icon('more-horiz', 13));
  more.addEventListener('click', (e) => {
    e.stopPropagation();
    openGroupMenu(more, g);
  });

  row.append(caret, dot, name, count, more);
  row.addEventListener('click', () => {
    g.open = !g.open;
    saveGroups();
    renderTopics();
  });

  // drop a chat here to file it
  row.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    row.classList.add('drop');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop'));
  row.addEventListener('drop', (e) => {
    e.preventDefault();
    row.classList.remove('drop');
    const id = e.dataTransfer.getData('text/plain');
    if (!id) return;
    const chat =
      state.topics.find((t) => t.id === id) ||
      state.groups.flatMap((x) => x.chats).find((c) => c.id === id) || { id, title: 'Chat' };
    // a chat lives in one folder
    for (const other of state.groups) other.chats = other.chats.filter((c) => c.id !== id);
    if (!g.chats.some((c) => c.id === id)) g.chats.unshift({ ...chat });
    g.open = true;
    saveGroups();
    renderTopics();
  });

  wrap.appendChild(row);

  if (g.open && g.chats.length) {
    for (const c of g.chats) {
      const live = state.topics.find((t) => t.id === c.id);
      wrap.appendChild(topicRow(live ? { ...c, ...live } : c, true));
    }
  }

  return wrap;
}

function renderTopics() {
  const box = $('#topics');
  box.textContent = '';

  const filed = new Set(state.groups.flatMap((g) => g.chats.map((c) => c.id)));
  const loose = state.topics.filter((t) => !filed.has(t.id));

  if (!state.groups.length && !loose.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = state.folder ? 'No chats yet' : 'Open a folder to keep a history';
    box.appendChild(e);
    return;
  }

  const needle = state.filter.trim().toLowerCase();
  const match = (t) => !needle || String(t.title || '').toLowerCase().includes(needle);

  for (const g of state.groups) {
    if (needle && !match({ title: g.name }) && !g.chats.some(match)) continue;
    box.appendChild(groupRow(g));
  }
  for (const t of loose) {
    if (match(t)) box.appendChild(topicRow(t, false));
  }
}

/** Reopen a saved conversation: transcript first, then the context it needs. */
async function openTopic(id) {
  try {
    const detail = await get(`/api/chats/${encodeURIComponent(id)}`);
    const chat = detail.chat || {};
    const messages = Array.isArray(detail.messages) ? detail.messages : [];

    state.chatId = chat.id || id;
    if (chat.project_id) state.projectId = chat.project_id;
    state.messages = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.text }));

    renderTranscript(messages);
    renderTopics();
    setChatHeader(chat.title || 'Chat');
    show('view-chat');
  } catch (err) {
    term().appendChild(line('t-err', '✕ ' + err.message));
    show('view-chat');
  }
}

function userBubble(text, images) {
  const turn = document.createElement('div');
  turn.className = 'turn you';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  turn.appendChild(bubble);

  if (Array.isArray(images) && images.length) {
    const strip = document.createElement('div');
    strip.className = 'bubble-strip';
    for (const img of images) strip.appendChild(attachCard(img, null));
    turn.appendChild(strip);
  }
  return turn;
}

/** Rebuild a saved conversation with the same pieces the live turn uses. */
function renderTranscript(messages) {
  clearTerm();
  let turn = null;

  for (const m of messages) {
    if (m.role === 'user') {
      term().appendChild(userBubble(m.text));
      turn = null;
    } else if (m.role === 'work') {
      let steps = [];
      try {
        steps = JSON.parse(m.text);
      } catch {
        steps = [];
      }
      if (!turn) {
        turn = turnBuilder();
        term().appendChild(turn.el);
      }
      const log = turn.log();
      for (const step of steps) {
        if (step.kind === 'cards' && Array.isArray(step.cards) && step.cards.length) {
          turn.el.appendChild(cardsBlock(step.cards));
          continue;
        }
        const label = String(step.label || step.tool || 'tool');
        const wrote = label.match(/^wrote (.+)$/);
        if (wrote) {
          const m2 = String(step.result || '').match(/\+(\d+)\s+−(\d+)/);
          const path = step.diff && step.diff.path ? step.diff.path : wrote[1];
          log.file(
            path,
            m2 ? Number(m2[1]) : 0,
            m2 ? Number(m2[2]) : 0,
            step.diff ? String(step.diff.before ?? '') : undefined,
            step.diff ? String(step.diff.after ?? '') : undefined,
          );
          continue;
        }
        const words = toolWord(step.tool, label);
        const target = label.replace(new RegExp('^' + words.verb + '\\s*', 'i'), '') || label;
        log.step(step.tool, words.verb, target);
      }
    } else if (m.role === 'assistant') {
      if (!turn) {
        turn = turnBuilder();
        term().appendChild(turn.el);
      }
      turn.text().textContent = m.text;
    }
  }
  if (turn) turn.finish();
  void decorateIn(term(), false);
  scrollTerm();
}

/** The pill belongs to the group now; the chat's own title lives in the sidebar. */
function setChatHeader() {
  window.agentGroup?.loadFor(state.chatId || null);
}

function newChat() {
  setChatHeader('New chat');
  state.chatId = null;
  state.messages = [];
  clearTerm();
  renderTopics();
  show('view-start');
  const p = $('#view-start .prompt');
  if (p) p.focus();
}


/* ─────────────────────────── changed files ───────────────────────────── */

const SVG_NS = 'http://www.w3.org/2000/svg';

/* ─────────────────────────────── iconoir ─────────────────────────────── */

const ICONS = window.ICONOIR || {};
if (!Object.keys(ICONS).length) console.warn('icons.js missing — run: npm run icons');

/**
 * One icon from the pack. Iconoir draws on a 24-unit grid at 1.5 stroke, so a
 * 16px render would look a hair thin next to 13px text: the default stroke is
 * nudged to 1.9 to hold the same weight the old 16-unit drawings had.
 */
function icon(name, size = 16, cls = '', stroke) {
  // a constant 1.25px of ink whatever the box, so 11px carets are not pale
  const weight = stroke || Math.min(3.4, Math.max(1.4, 30 / size));
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(weight));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  svg.innerHTML = ICONS[name] || ICONS.page || '';
  return svg;
}

/** Static markup carries <span data-icon="…">; swap those for real svgs. */
function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    const svg = icon(el.dataset.icon, Number(el.dataset.size || 16), el.dataset.iconClass || '');
    el.replaceWith(svg);
  }
}

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'a', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img',
];

/** Prose is markdown. The model's output is untrusted, so it is sanitised
 *  before it ever touches the document. */
function renderMarkdown(text) {
  const box = document.createElement('div');
  box.className = 'md';

  if (typeof window.marked === 'undefined' || typeof window.DOMPurify === 'undefined') {
    box.textContent = text;
    return box;
  }

  const html = window.marked.parse(text, { gfm: true, breaks: true });
  box.innerHTML = window.DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['href', 'title', 'alt', 'src', 'width', 'height', 'class'],
    FORBID_TAGS: ['style', 'iframe', 'object', 'embed', 'form', 'input'],
    FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick'],
  });

  // the only class that may survive is the fence's own language tag
  for (const node of box.querySelectorAll('[class]')) {
    for (const cls of [...node.classList]) {
      if (!/^language-[a-z0-9_+-]+$/i.test(cls)) node.classList.remove(cls);
    }
  }

  // every link leaves the app, never this window
  for (const a of box.querySelectorAll('a[href]')) {
    a.target = '_blank';
    a.rel = 'noreferrer noopener';
  }

  decorateCode(box);
  return box;
}

/* ──────────────────────────── code blocks ─────────────────────────────── */

const LANG_NAMES = {
  js: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript',
  javascript: 'JavaScript', typescript: 'TypeScript', node: 'JavaScript',
  python: 'Python', ruby: 'Ruby', rust: 'Rust', golang: 'Go', go: 'Go',
  'c++': 'C++', 'c#': 'C#', 'objective-c': 'Objective-C', kotlin: 'Kotlin',
  shell: 'Shell', console: 'Shell', terminal: 'Shell', cmd: 'Shell',
  jsonc: 'JSON', yml: 'YAML', 'html+xml': 'HTML', markdown: 'Markdown',
  sqlite: 'SQL', postgres: 'SQL', psql: 'SQL', 'dockerfile': 'Dockerfile',
  text: 'Text', txt: 'Text', none: 'Text', xml: 'XML', ini: 'INI',
  py: 'Python', rb: 'Ruby', rs: 'Rust', go: 'Go', java: 'Java', c: 'C',
  cpp: 'C++', cs: 'C#', php: 'PHP', swift: 'Swift', kt: 'Kotlin',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', fish: 'Shell', ps1: 'PowerShell',
  json: 'JSON', yml: 'YAML', yaml: 'YAML', toml: 'TOML', ini: 'INI',
  css: 'CSS', scss: 'SCSS', less: 'Less', html: 'HTML', xml: 'XML', svg: 'SVG',
  md: 'Markdown', sql: 'SQL', graphql: 'GraphQL', dockerfile: 'Dockerfile',
  diff: 'Diff', http: 'HTTP', makefile: 'Makefile', plaintext: 'Text',
};

/**
 * Every fenced block gets a header with its language and a copy button, and
 * the code inside is highlighted. Runs after sanitising, so the spans are ours.
 */
function decorateCode(box) {
  for (const pre of box.querySelectorAll('pre')) {
    const code = pre.querySelector('code');
    if (!code) continue;

    const cls = [...code.classList].find((c) => c.startsWith('language-') || c.startsWith('lang-'));
    const raw = cls ? cls.replace(/^language-|^lang-/, '') : '';
    const source = code.textContent;

    let html = null;
    let lang = raw;
    if (typeof window.hljs !== 'undefined') {
      try {
        if (raw && window.hljs.getLanguage(raw)) {
          html = window.hljs.highlight(source, { language: raw, ignoreIllegals: true }).value;
        } else if (raw && /^(text|plaintext|txt|none)$/i.test(raw)) {
          html = null;
        } else {
          const auto = window.hljs.highlightAuto(source);
          if (auto.relevance >= 5) {
            html = auto.value;
            lang = lang || auto.language;
          }
        }
      } catch {
        html = null;
      }
    }

    if (html) {
      code.innerHTML = html;
      code.classList.add('hljs');
    } else {
      code.textContent = source;
    }

    const head = document.createElement('div');
    head.className = 'code-head';

    const name = document.createElement('span');
    name.className = 'code-lang';
    name.textContent = LANG_NAMES[String(lang).toLowerCase()] || (lang ? String(lang) : 'code');
    head.appendChild(name);

    const copy = document.createElement('button');
    copy.className = 'code-copy';
    copy.type = 'button';
    copy.textContent = 'Copy';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(source);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Copy failed';
      }
      setTimeout(() => {
        copy.textContent = 'Copy';
      }, 1200);
    });
    head.appendChild(copy);

    const wrap = document.createElement('div');
    wrap.className = 'code-block';
    pre.replaceWith(wrap);
    wrap.append(head, pre);
  }
}


function svgEl(name, attrs) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/** A chevron: the down arrow with no tail. */
function chevron(cls) {
  return icon('nav-arrow-down', 11, cls);
}

/** The language mark, on a paper tile so a brand colour never disappears. */
function fileIcon(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  const entry = FILE_ICONS[ext];
  const tile = document.createElement('span');
  tile.className = 'file-ico';
  if (!entry) {
    const fallback = icon('page', 9);
    fallback.style.color = '#4a5260';
    tile.appendChild(fallback);
    return tile;
  }
  const svg = svgEl('svg', { viewBox: '0 0 24 24', fill: entry.color });
  svg.setAttribute('aria-hidden', 'true');
  svg.append(svgEl('path', { d: entry.d }));
  tile.title = entry.name;
  tile.appendChild(svg);
  return tile;
}

/** Line diff: equal / added / removed, capped so a huge file cannot stall. */
function lineDiff(before, after) {
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  if (a.length * b.length > 250_000) {
    return [...a.map((s) => ({ t: 'del', s })), ...b.map((s) => ({ t: 'add', s }))];
  }
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ t: 'eq', s: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ t: 'del', s: a[i++] });
    } else {
      ops.push({ t: 'add', s: b[j++] });
    }
  }
  while (i < n) ops.push({ t: 'del', s: a[i++] });
  while (j < m) ops.push({ t: 'add', s: b[j++] });
  return ops;
}

/** Pair removals with additions so the two columns line up. */
function pairedRows(before, after) {
  const rows = [];
  let ln = 1;
  let rn = 1;
  let dels = [];
  let adds = [];

  const flush = () => {
    const n = Math.max(dels.length, adds.length);
    for (let k = 0; k < n; k++) {
      const l = dels[k];
      const r = adds[k];
      rows.push({
        t: l && r ? 'chg' : l ? 'del' : 'ins',
        l: l ? { n: ln++, s: l.s } : null,
        r: r ? { n: rn++, s: r.s } : null,
      });
    }
    dels = [];
    adds = [];
  };

  for (const op of lineDiff(before, after)) {
    if (op.t === 'eq') {
      flush();
      rows.push({ t: 'eq', l: { n: ln++, s: op.s }, r: { n: rn++, s: op.s } });
    } else if (op.t === 'del') dels.push(op);
    else adds.push(op);
  }
  flush();
  return rows;
}

/** Keep two lines of context; collapse untouched runs into a ⋯ row. */
function withContext(rows, keep = 2) {
  const near = rows.map((r, i) => {
    for (let d = -keep; d <= keep; d++) {
      const o = rows[i + d];
      if (o && o.t !== 'eq') return true;
    }
    return false;
  });
  const out = [];
  let skipping = false;
  rows.forEach((r, i) => {
    if (r.t === 'eq' && !near[i]) {
      if (!skipping) out.push({ t: 'gap' });
      skipping = true;
    } else {
      skipping = false;
      out.push(r);
    }
  });
  return out;
}

/** Two columns, aligned by line. Only this (and real code) uses the mono face. */
function sideBySide(before, after) {
  const grid = document.createElement('div');
  grid.className = 'diff';

  const cell = (cls, text) => {
    const c = document.createElement('span');
    c.className = 'dcell ' + cls;
    c.textContent = text ?? '';
    return c;
  };

  for (const row of withContext(pairedRows(before, after)).slice(0, 500)) {
    if (row.t === 'gap') {
      grid.append(cell('dnum', ''), cell('dgap', '⋯'), cell('dnum', ''), cell('dgap', ''));
      continue;
    }
    grid.append(
      cell('dnum', row.l ? row.l.n : ''),
      cell('dcode ' + (row.t === 'del' ? 'del' : row.t === 'chg' ? 'del' : 'eq'), row.l ? row.l.s : ''),
      cell('dnum', row.r ? row.r.n : ''),
      cell('dcode ' + (row.t === 'ins' ? 'add' : row.t === 'chg' ? 'add' : 'eq'), row.r ? row.r.s : ''),
    );
  }
  return grid;
}

/**
 * One row per changed file: [mark] name  +n −m  ›
 * The chevron opens the side-by-side diff when the turn carried one.
 */
function fileRow(path, added, removed, before, after) {
  const name = path.split('/').pop();
  const wrap = document.createElement('div');
  wrap.className = 'file';

  const head = document.createElement('button');
  head.className = 'file-head';
  head.type = 'button';
  head.append(fileIcon(name));

  const nm = document.createElement('span');
  nm.className = 'file-nm';
  nm.textContent = name;
  nm.title = path;
  head.appendChild(nm);

  const counts = document.createElement('span');
  counts.className = 'file-counts';
  if (added) {
    const a = document.createElement('span');
    a.className = 'file-add';
    a.textContent = `+${added}`;
    counts.appendChild(a);
  }
  if (removed) {
    const d = document.createElement('span');
    d.className = 'file-del';
    d.textContent = `−${removed}`;
    counts.appendChild(d);
  }
  head.appendChild(counts);

  const hasBody = typeof before === 'string' && typeof after === 'string';
  if (hasBody) {
    head.appendChild(chevron('file-caret'));
  }

  wrap.appendChild(head);

  if (hasBody) {
    const body = document.createElement('div');
    body.className = 'file-body';
    body.hidden = true;
    body.appendChild(sideBySide(before, after));
    wrap.appendChild(body);
    head.addEventListener('click', () => {
      body.hidden = !body.hidden;
      head.classList.toggle('open', !body.hidden);
    });
  }

  return wrap;
}

/* ──────────────────────────── questions ──────────────────────────────── */

/**
 * The engine stops mid-turn to ask something: a question with options, or
 * permission to run a tool. Until this is answered the run sits there, so the
 * card is not decoration — it is the only way the turn continues.
 */
/* ───────────────────────────── diagrams ───────────────────────────────── */

const FENCE = /```([a-zA-Z0-9_+-]*)\s*\n([\s\S]*?)```/g;
/** Local models often drop the `mermaid` tag; the first keyword is proof enough. */
const DIAGRAM_START =
  /^\s*(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|quadrantChart|gitGraph|C4Context|block-beta)\b/;
let diagramSeq = 0;

function mermaidReady() {
  if (typeof window.mermaid === 'undefined') return false;
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: state.theme === 'light' ? 'default' : 'dark',
    fontFamily: 'Inter, sans-serif',
    flowchart: { curve: 'basis', htmlLabels: true },
  });
  return true;
}

/** The diagram's own kind names the file: diagram/flowchart-01.mmd */
function diagramName(code) {
  const head = /^\s*(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|gantt|pie|mindmap|timeline|quadrantChart|gitGraph)/m.exec(code);
  const kind = head ? head[1] : 'diagram';
  return kind.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
}

/** Every diagram is a real file in the project, and a row in Outputs. */
async function saveDiagram(code) {
  if (!state.projectId) return;
  diagramSeq += 1;
  const path = `diagrams/${String(diagramSeq).padStart(2, '0')}-${diagramName(code)}.mmd`;
  try {
    await put('/api/fs/file', { path, text: code + '\n', project_id: state.projectId });
    state.outputs.set(path, { kind: 'diagram', added: code.split('\n').length, removed: 0 });
    if (state.view === 'view-outputs') renderOutputs();
  } catch {
    /* a diagram that cannot be saved is still worth drawing */
  }
}

/**
 * Web images, as cards: a rounded square, a bold title, a dim description.
 * The agent supplies the URLs; the page proves each one loads before showing
 * it, and a dead image says so instead of leaving a hole.
 */
function cardsBlock(list) {
  const wrap = document.createElement('div');
  wrap.className = 'cards';

  for (const c of list.slice(0, 8)) {
    if (!c || !c.image) continue;
    const card = document.createElement(c.source ? 'a' : 'div');
    card.className = 'imgcard';
    if (c.source) {
      card.href = c.source;
      card.target = '_blank';
      card.rel = 'noreferrer';
    }

    const media = document.createElement('div');
    media.className = 'imgcard-media';
    const img = document.createElement('img');
    img.src = String(c.image);
    img.alt = String(c.title || '');
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.addEventListener('error', () => media.classList.add('broken'));
    media.appendChild(img);

    const title = document.createElement('div');
    title.className = 'imgcard-title';
    title.textContent = String(c.title || 'Untitled');

    const desc = document.createElement('div');
    desc.className = 'imgcard-desc';
    desc.textContent = String(c.description || '');

    card.append(media, title, desc);

    // credit: a circle holding the source site's own favicon
    if (c.source) {
      let host = '';
      try {
        host = new URL(c.source).hostname.replace(/^www\./, '');
      } catch {
        host = '';
      }
      if (host) {
        const credit = document.createElement('span');
        credit.className = 'imgcard-credit';
        credit.title = host;

        const icon = document.createElement('img');
        icon.src = `https://${host}/favicon.ico`;
        icon.alt = '';
        icon.loading = 'lazy';
        icon.referrerPolicy = 'no-referrer';
        icon.decoding = 'async';
        icon.addEventListener('error', () => {
          icon.remove();
          const letter = document.createElement('i');
          letter.textContent = host.charAt(0).toUpperCase();
          credit.appendChild(letter);
        });
        credit.appendChild(icon);

        const label = document.createElement('span');
        label.className = 'imgcard-src';
        label.textContent = host;

        card.append(credit, label);
      }
    }
    wrap.appendChild(card);
  }
  return wrap;
}

function parseCards(body) {
  try {
    const data = JSON.parse(body);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function diagramBlock(code, save) {
  const box = document.createElement('div');
  box.className = 'diagram';
  box.dataset.code = code;
  try {
    if (!mermaidReady()) throw new Error('mermaid did not load');
    const { svg } = await window.mermaid.render(`d${Date.now().toString(36)}${diagramSeq}`, code);
    const holder = document.createElement('div');
    holder.className = 'diagram-svg';
    holder.innerHTML = svg;
    box.appendChild(holder);
    if (save) void saveDiagram(code);
  } catch (err) {
    const pre = document.createElement('pre');
    pre.className = 'diagram-raw';
    pre.textContent = code;
    box.append(pre, line('t-err', 'diagram: ' + String(err?.message || err).slice(0, 220)));
  }
  return box;
}

/** Split a finished text block into prose and rendered diagrams. */
async function decorate(el, save, force) {
  if (!force && el.dataset.decorated === '1') return;
  const raw = el.textContent || '';
  if (!raw.trim()) return;
  el.dataset.decorated = '1';

  // split the answer into prose and the blocks that draw something
  const parts = [];
  let last = 0;
  let m;
  FENCE.lastIndex = 0;
  while ((m = FENCE.exec(raw))) {
    const lang = (m[1] || '').trim();
    const body = (m[2] || '').trim();
    if (m.index > last) parts.push({ text: raw.slice(last, m.index) });
    if (/^cards$/i.test(lang)) parts.push({ cards: body });
    else if (/^mermaid$/i.test(lang) || DIAGRAM_START.test(body)) parts.push({ code: body });
    else parts.push({ text: m[0] });
    last = m.index + m[0].length;
  }
  if (last < raw.length) parts.push({ text: raw.slice(last) });

  el.textContent = '';
  for (const part of parts) {
    if (part.cards) {
      const list = parseCards(part.cards);
      if (list.length) el.appendChild(cardsBlock(list));
      else {
        const pre = document.createElement('pre');
        pre.className = 'diagram-raw';
        pre.textContent = part.cards;
        el.appendChild(pre);
      }
    } else if (part.code) {
      el.appendChild(await diagramBlock(part.code, save));
    } else {
      const prose = part.text.trim();
      if (!prose) continue;
      el.appendChild(renderMarkdown(prose));
    }
  }
}

async function reThemeDiagrams() {
  for (const box of [...document.querySelectorAll('.diagram')]) {
    const code = box.dataset.code;
    if (!code) continue;
    box.replaceWith(await diagramBlock(code, false));
  }
}

async function decorateIn(root, save) {
  for (const el of root.querySelectorAll('.turn.agent .text')) {
    await decorate(el, save, true);
  }
}


/** A small mark for each verb, so a work log reads at a glance. */
const STEP_ICONS = {
  Read: 'book',
  Write: 'edit-pencil',
  Edit: 'edit-pencil',
  Run: 'terminal',
  Test: 'flask',
  Search: 'search',
  Check: 'check-circle',
  List: 'list',
  Open: 'open-in-window',
  Ask: 'help-circle',
};

function stepIcon(noun) {
  return icon(STEP_ICONS[noun] || 'page', 15, 'ico');
}

/* ──────────────────────────── the work log ───────────────────────────── */

/** tool → the word a row uses (past tense) and the word a count uses (noun). */
const TOOL_WORDS = {
  read: { noun: 'Read', verb: 'Read' },
  write: { noun: 'Write', verb: 'Wrote' },
  edit: { noun: 'Edit', verb: 'Edited' },
  run: { noun: 'Run', verb: 'Ran' },
  test: { noun: 'Test', verb: 'Tested' },
  search: { noun: 'Search', verb: 'Searched' },
  check: { noun: 'Check', verb: 'Checked' },
  list: { noun: 'List', verb: 'Listed' },
  open: { noun: 'Open', verb: 'Opened' },
  ask: { noun: 'Ask', verb: 'Asked' },
};

function toolWord(tool, label) {
  const t = String(tool || '').toLowerCase();
  if (/read|digest/.test(t)) return TOOL_WORDS.read;
  if (/write/.test(t)) return TOOL_WORDS.write;
  if (/edit|patch|replace/.test(t)) return TOOL_WORDS.edit;
  if (/^run|shell|bash/.test(t)) return TOOL_WORDS.run;
  if (/test/.test(t)) return TOOL_WORDS.test;
  if (/search|web|fetch|research/.test(t)) return TOOL_WORDS.search;
  if (/diag|lsp|check|definition|reference|symbol|hover/.test(t)) return TOOL_WORDS.check;
  if (/list|dir/.test(t)) return TOOL_WORDS.list;
  if (/open|surface|serve/.test(t)) return TOOL_WORDS.open;
  if (/ask|question/.test(t)) return TOOL_WORDS.ask;
  const word = String(label || t || 'Step').split(/\s+/)[0];
  return { noun: word.charAt(0).toUpperCase() + word.slice(1), verb: word.charAt(0).toUpperCase() + word.slice(1) };
}

/**
 * A work log: one segment of the turn. Open while it runs, compressed to a
 * tally when it ends — "2 Read, 1 Write, 3 Edit", zero counts omitted.
 */
function workLog() {
  const wrap = document.createElement('div');
  wrap.className = 'worklog open';

  const head = document.createElement('button');
  head.className = 'worklog-head';
  head.type = 'button';
  const title = document.createElement('span');
  title.className = 'worklog-title';
  title.textContent = 'Working';
  const counts = document.createElement('span');
  counts.className = 'worklog-counts';
  head.append(title, counts);

  const body = document.createElement('div');
  body.className = 'worklog-body';

  const tally = new Map();
  const recount = () => {
    counts.textContent = '';
    for (const [noun, n] of tally) {
      if (!n) continue;
      const span = document.createElement('span');
      span.className = 'wc';
      const b = document.createElement('b');
      b.textContent = String(n);
      span.append(b, document.createTextNode(' ' + noun));
      counts.appendChild(span);
    }
  };

  head.addEventListener('click', () => {
    const open = !wrap.classList.contains('open');
    wrap.classList.toggle('open', open);
    body.hidden = !open;
  });

  wrap.append(head, body);

  const note = (noun) => {
    tally.set(noun, (tally.get(noun) || 0) + 1);
    recount();
  };

  return {
    el: wrap,
    body,
    /** verb + target: the condensed row */
    step(tool, verb, target, tone) {
      const words = toolWord(tool, verb);
      note(words.noun);
      const row = document.createElement('div');
      row.className = 'step' + (tone ? ' ' + tone : '');
      row.appendChild(stepIcon(words.noun));
      const v = document.createElement('span');
      v.className = 'verb';
      v.textContent = verb;
      const t = document.createElement('span');
      t.className = 'target';
      t.textContent = target;
      t.title = target;
      row.append(v, t);
      body.appendChild(row);
      return row;
    },
    /** a write: the file row, which opens its own side-by-side diff */
    file(path, added, removed, before, after) {
      note(TOOL_WORDS.write.noun);
      body.appendChild(fileRow(path, added, removed, before, after));
    },
    done() {
      title.textContent = 'Worked';
      wrap.classList.remove('open');
      body.hidden = true;
    },
    setTitle(text) {
      title.textContent = text;
    },
  };
}

/* ───────────────────────── the turn, part by part ─────────────────────── */

/**
 * A turn is a sequence, not a transcript-then-log: text arrives, a tool runs,
 * more text arrives. Each block is appended in the order it happened.
 */
function turnBuilder() {
  const el = document.createElement('div');
  el.className = 'turn agent';
  const logs = [];
  let last = null;
  let textEl = null;
  let log = null;

  return {
    el,
    logs,
    text() {
      if (last !== 'text') {
        textEl = document.createElement('div');
        textEl.className = 'text';
        el.appendChild(textEl);
        last = 'text';
      }
      return textEl;
    },
    log() {
      if (last !== 'log') {
        log = workLog();
        el.appendChild(log.el);
        logs.push(log);
        last = 'log';
      }
      return log;
    },
    finish() {
      for (const l of logs) l.done();
    },
  };
}

/* ─────────────────────────────── rewind ──────────────────────────────── */

/** The last turn that can be rewound, so ⌘Z has something to act on. */
let lastRewind = null;

/** Put back every file this turn wrote. The engine keeps the checkpoints. */
function rewindButton(beforeTs) {
  const row = document.createElement('div');
  row.className = 'rewind';

  const b = document.createElement('button');
  b.className = 'rewind-btn';
  b.type = 'button';
  b.textContent = 'Restore files';
  b.title = 'Restore every file this turn wrote to how it was before';

  const restore = async () => {
    if (b.disabled) return;
    b.disabled = true;
    b.textContent = 'Restoring…';
    try {
      const out = await post(`/api/projects/${encodeURIComponent(state.projectId)}/rewind`, { beforeTs });
      const n = Array.isArray(out?.restored) ? out.restored.length : 0;
      row.textContent = n ? `Restored ${n} file${n === 1 ? '' : 's'}` : 'Nothing to restore';
      row.classList.add('done');
      lastRewind = null;
    } catch (err) {
      b.disabled = false;
      b.textContent = 'Restore files';
      row.appendChild(line('t-err', err.message));
    }
  };

  b.addEventListener('click', restore);

  const key = document.createElement('kbd');
  key.textContent = '⌘Z';
  key.setAttribute('aria-hidden', 'true');

  row.append(b, key);
  lastRewind = restore;
  return row;
}

// ⌘Z restores the last turn's files, unless you are typing.
window.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
  if (e.key.toLowerCase() !== 'z') return;
  const el = e.target;
  const typing =
    el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  if (typing || !lastRewind) return;
  e.preventDefault();
  lastRewind();
});

/* ───────────────────────────── the turn ──────────────────────────────── */

function term() {
  return $('#term');
}
function scrollTerm() {
  const t = term();
  t.scrollTop = t.scrollHeight;
}
function line(cls, text) {
  const d = document.createElement('div');
  d.className = cls;
  if (text != null) d.textContent = text;
  return d;
}
function clearTerm() {
  term().textContent = '';
}

/** A chat needs a project before the engine will file it. */
async function ensureProject() {
  if (state.projectId) return true;
  if (!state.workspace) return false;
  try {
    const out = await post('/api/projects/open', { path: state.workspace });
    state.projectId = out.project?.id || null;
    state.folder = state.folder || out.opened?.root || state.workspace;
    state.folderName = state.folderName || out.opened?.name || 'workspace';
    state.branch = state.branch || out.opened?.branch || '';
    syncComposers();
    return !!state.projectId;
  } catch {
    return false;
  }
}

async function submit(raw) {
  const text = String(raw || '').trim();
  if (!text || state.busy) return;

  show('view-chat');

  const attached = state.attachments.slice();
  const said = userBubble(text, attached);
  const addressed = window.agentGroup?.resolve(text) || null;
  window.agentGroup?.stamp(said, addressed);
  term().appendChild(said);
  state.attachments = [];
  renderAttachments();

  const turn = turnBuilder();
  window.agentGroup?.label(turn.el, addressed?.role);
  term().appendChild(turn.el);

  const caret = document.createElement('span');
  caret.className = 'caret';

  scrollTerm();

  // the conversation the engine sees: everything said so far, plus this
  state.messages.push({ role: 'user', content: text });

  const work = [];
  let answer = '';
  const startedAt = Date.now();

  // The prose is re-rendered from the raw text on a throttle, so markdown
  // lands while the answer is still arriving instead of all at the end.
  let streamRaw = '';
  let refined = false;
  let painting = false;
  let paintTimer = null;

  const paint = async () => {
    if (painting) return;
    painting = true;
    try {
      const el = turn.text();
      el.textContent = streamRaw;
      await decorate(el, false, true);
      if (state.busy && !el.contains(caret)) el.appendChild(caret);
      refined = true;
    } finally {
      painting = false;
    }
    scrollTerm();
  };

  const queuePaint = () => {
    if (paintTimer) return;
    paintTimer = setTimeout(() => {
      paintTimer = null;
      void paint();
    }, 320);
  };

  state.busy = new AbortController();
  setBusy(true);
  renderTopics();

  try {
    if (!(await ensureProject())) {
      turn.log().step('note', 'Note', 'no folder open — this chat will not be saved');
    }

    await stream(
      '/api/llm/stream',
      {
        messages: state.messages,
        system: addressed?.system,
        tools: true,
        mode: state.surface === 'chat' ? 'talk' : state.mode,
        surface: state.surface,
        images: attached.length ? attached.map((a) => a.dataUrl) : undefined,
        projectId: state.projectId || undefined,
      },
      (ev) => {
        if (ev.token) {
          answer += ev.token;
          streamRaw += ev.token;
          if (refined) {
            queuePaint();
          } else {
            const el = turn.text();
            el.appendChild(document.createTextNode(ev.token));
            if (!el.contains(caret)) el.appendChild(caret);
            // once there is something worth rendering, switch to markdown
            if (/```|\*\*|^#{1,6} |\n[-*] |\n\|/.test(streamRaw)) void paint();
            scrollTerm();
          }
        }

        if (ev.action) {
          const label = ev.action.label || ev.action.name || 'tool';
          if (ev.action.name === 'computer') {
            // reading the Mac is never silent: it goes in the transcript with
            // the icon of the app it touched, not just inside a work log
            const line = document.createElement('div');
            line.className = 'read-line';
            const icon = document.createElement('img');
            icon.className = 'read-icon';
            icon.alt = '';
            if (window.desktop?.computerIcon) {
              window.desktop
                .computerIcon(ev.action.app || '')
                .then((url) => { if (url) icon.src = url; else icon.remove(); })
                .catch(() => icon.remove());
            } else {
              icon.remove();
            }
            const who = document.createElement('b');
            who.textContent = addressed?.role?.name || 'An agent';
            const what = document.createElement('span');
            what.textContent = ' ' + label;
            line.append(icon, who, what);
            turn.el.appendChild(line);
          }
          const words = toolWord(ev.action.name, label);
          const target = label.replace(new RegExp('^' + words.verb + '\\s*', 'i'), '') || label;
          const log = turn.log();
          const row = log.step(ev.action.name, words.verb, target, /fail|error|could not/i.test(label) ? 'fail' : undefined);
          if (ev.action.result) {
            const res = document.createElement('div');
            res.className = 'step-result';
            res.textContent = String(ev.action.result).slice(0, 600);
            row.appendChild(res);
          }
          if (Array.isArray(ev.action.images) && ev.action.images.length) {
            const shots = ev.action.images.map((src, i) => ({
              image: String(src),
              title: i === 0 ? String(ev.action.label || 'Screenshot') : `View ${i + 1}`,
              description: 'Captured by the agent while checking the page.',
              source: '',
            }));
            turn.el.appendChild(cardsBlock(shots));
            work.push({ tool: 'check_ui', label: `captured ${shots.length} screenshot${shots.length === 1 ? '' : 's'}`, kind: 'cards', cards: shots });
          }
          work.push({
            tool: ev.action.name,
            label,
            result: ev.action.result ? String(ev.action.result).slice(0, 600) : undefined,
          });
          scrollTerm();
        }

        if (ev.diff) {
          const { path, before = '', after = '' } = ev.diff;
          const b = before.split('\n').length;
          const a2 = after.split('\n').length;
          const added = Math.max(0, a2 - b);
          const removed = Math.max(0, b - a2);

          turn.log().file(path, added, removed, before, after);

          work.push({
            tool: 'write',
            label: `wrote ${path}`,
            result: `+${added} −${removed}`,
            kind: 'diff',
            diff: { path, before, after },
          });
          scrollTerm();
        }

        if (ev.surface && ev.surface.kind === 'browser' && ev.surface.url) {
          void openBrowser(ev.surface.url);
        }

        if (Array.isArray(ev.cards) && ev.cards.length) {
          turn.el.appendChild(cardsBlock(ev.cards));
          work.push({
            tool: 'images',
            label: `${ev.cards.length} image${ev.cards.length === 1 ? '' : 's'}`,
            kind: 'cards',
            cards: ev.cards,
          });
          scrollTerm();
        }

        if (ev.question && ev.question.questions && ev.question.questions.length) {
          pending = {
            kind: 'question',
            set: ev.question,
            index: 0,
            answers: {},
            draft: '',
            custom: false,
            error: null,
          };
          renderAsk();
        }

        if (ev.permission) {
          pending = { kind: 'permission', ask: ev.permission };
          renderAsk();
        }

        if (ev.usage) {
          state.usage = ev.usage;
          if (insp.open) void renderPanel();
        }
        if (ev.verify) {
          state.verify = ev.verify;
          if (insp.open) void renderPanel();
        }
        if (ev.error) {
          turn.text().appendChild(line('t-err', ev.error));
        }
      },
      state.busy.signal,
    );
  } catch (err) {
    if (err.name !== 'AbortError') turn.text().appendChild(line('t-err', err.message));
  } finally {
    if (paintTimer) {
      clearTimeout(paintTimer);
      paintTimer = null;
    }
    caret.remove();
    state.busy = null;
    setBusy(false);
    if (pending) {
      pending = null;
      renderAsk();
    }

    if (answer.trim()) {
      state.messages.push({ role: 'assistant', content: answer });
      turn.finish();
      void decorateIn(turn.el, true);
      void saveTurn(text, answer, work);
      if (work.some((w) => w.tool === 'write') && state.projectId) {
        turn.el.appendChild(rewindButton(startedAt));
      }
    } else {
      state.messages.pop();
      for (const l of turn.logs) l.el.hidden = true;
      const el = turn.el.querySelector('.text');
      if (!el || !el.textContent.trim()) {
        turn.text().textContent = 'Nothing came back.';
        turn.text().classList.add('quiet');
      }
      turn.finish();
    }
    scrollTerm();
  }
}

/** Write the turn back so Topics can list it and a restart can reopen it. */
async function saveTurn(user, assistant, work) {
  if (!state.projectId) return;
  try {
    const out = await post('/api/chats/log', {
      projectId: state.projectId,
      chatId: state.chatId || '',
      user,
      assistant,
      work: work.slice(-40),
      userTs: Date.now(),
    });
    if (out?.chat?.id) state.chatId = out.chat.id;
    await Promise.all([loadTopics(), refreshGit()]);
  } catch (err) {
    term().appendChild(line('t-status', 'Could not save this chat: ' + err.message));
  }
}

function noteOutput(path, added, removed) {
  const prev = state.outputs.get(path) || { added: 0, removed: 0 };
  state.outputs.set(path, { added: prev.added + added, removed: prev.removed + removed });
}

function ago(at) {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/* ─────────────────────────────── outputs ─────────────────────────────── */

function renderOutputs() {
  const grid = $('#out-grid');
  grid.textContent = '';
  if (!state.outputs.size) {
    grid.appendChild(
      line('out-empty', 'Nothing written yet. Ask for a change and the files it touches land here.'),
    );
    return;
  }
  for (const [path, delta] of state.outputs) {
    const card = document.createElement('button');
    card.className = 'out';
    const thumb = document.createElement('div');
    thumb.className = 'thumb' + (delta.kind === 'diagram' ? ' dia' : '');
    thumb.innerHTML =
      delta.kind === 'diagram'
        ? '<svg viewBox="0 0 60 30" fill="none" stroke="currentColor" stroke-width="1.4">' +
          '<rect x="4" y="4" width="16" height="9" rx="2"/><rect x="40" y="4" width="16" height="9" rx="2"/>' +
          '<rect x="22" y="19" width="16" height="9" rx="2"/>' +
          '<path d="M20 8.5h20M12 13v6h14M48 13v6H34"/></svg>'
        : '<i class="l"></i><i class="l"></i><i class="l s"></i>';
    const meta = document.createElement('div');
    meta.className = 'out-meta';
    const b = document.createElement('b');
    b.textContent = path.split('/').pop();
    const code = document.createElement('code');
    code.textContent = path;
    meta.append(b, code);
    const st = document.createElement('span');
    st.className = 'st ' + (delta.kind === 'diagram' ? '' : delta.added ? 'ok' : '');
    st.textContent = delta.kind === 'diagram' ? 'diagram' : `+${delta.added} −${delta.removed}`;
    card.addEventListener('click', () => {
      const abs =
        delta.kind === 'diagram' || path.startsWith('/') ? path : `${state.folder || ''}/${path}`;
      if (host.openPath) void host.openPath(abs).catch(() => {});
    });
    card.append(thumb, meta, st);
    grid.appendChild(card);
  }
}

/* ──────────────────────────────── boot ───────────────────────────────── */

(async function boot() {
  state.base = state.base || null;

  // the engine base is needed before prefs can be read
  try {
    state.base = await host.base();
  } catch {
    /* handled below */
  }
  hydrateIcons();
  await hydratePrefs();
  state.theme = prefs.theme === 'light' ? 'light' : 'dark';
  state.mode = prefs.mode || 'code';
  state.surface = prefs.surface === 'chat' ? 'chat' : 'agent';
  state.groups = Array.isArray(prefs.groups) ? prefs.groups : [];
  state.folders = Array.isArray(prefs.folders) ? prefs.folders : [];

  applyTheme();
  $$('.surface-tab').forEach((t) => t.classList.toggle('on', t.dataset.surface === state.surface));
  wireBrowser();
  wireInspector();
  renderTopics();

  try {
    state.base = await host.base();
    const config = await get('/api/config');
    state.model = config?.model || '';
    state.provider = config?.kind || '';
    state.contextLength = Number(config?.contextLength) || 0;
    state.workspace = config?.workspace || null;
  } catch (err) {
    term().appendChild(line('t-err', '✕ engine unreachable: ' + err.message));
    show('view-chat');
  }

  syncComposers();
  await loadTopics();
  show('view-start');

  // Preview-in-a-browser hook. Never present inside Electron.
  if (!window.desktop) window.__tc = { openBrowser, closeBrowser, toggleInspector, openInspector, setPage, state,
  // test-only: drive the ask UI the way the stream does
  askQuestion: (set) => { pending = { kind: 'question', set, index: 0, answers: {}, draft: '', custom: false }; renderAsk(); },
  askPermission: (ask) => { pending = { kind: 'permission', ask }; renderAsk(); },
  getPending: () => pending, addFiles, icon, hydrateIcons, renderAttachments, prefs, hydratePrefs, savePref, openFolder, loadTopics, submit, openTopic, fileRow, lineDiff, sideBySide, workLog, turnBuilder, userBubble, renderTranscript, renderTopics, renderOutputs, decorateIn, cardsBlock, questionCard, permissionCard, rewindButton };
})();
