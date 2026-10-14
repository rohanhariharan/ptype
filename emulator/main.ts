import { DeviceOS, SCREEN, progressOf } from '../os';
import type { AgentAction, Host, Project, Region, Seed, Thread } from '../os';
import { renderFrame } from './render';
import { ApiClient } from './api-client';
import { CANNED_TRANSCRIPTS, SAMPLE_PROJECTS } from './fake-api';

const params = new URLSearchParams(location.search);
const API_BASE = params.get('api') ?? 'http://localhost:8787';
const DEVICE_KEY = params.get('key') ?? 'dev-demo';
const api = new ApiClient(API_BASE, DEVICE_KEY);

const canvas = document.getElementById('screen') as HTMLCanvasElement;
canvas.width = SCREEN;
canvas.height = SCREEN;
const ctx = canvas.getContext('2d')!;

const device = document.querySelector('.device') as HTMLElement;
const seedLog = document.getElementById('seed-log') as HTMLUListElement;
const debug = document.getElementById('debug') as HTMLElement;

const seeds: Seed[] = [];
const log: string[] = [];
let transcriptIdx = 0;

/** Local cache of server state, kept fresh for the synchronous OS. */
let cache: Project[] = SAMPLE_PROJECTS;
const threadsByTodo = new Map<string, Thread>();
const actionsByProject = new Map<string, AgentAction[]>();
let online = true;

async function refresh() {
  try {
    const snap = await api.snapshot();
    applySnapshot(snap);
    online = true;
  } catch {
    online = false;
  }
}

function applySnapshot(snap: { projects: Project[]; threads: Thread[]; actions: Record<string, AgentAction[]> }) {
  cache = snap.projects;
  threadsByTodo.clear();
  for (const t of snap.threads) threadsByTodo.set(t.todo_id, t);
  actionsByProject.clear();
  for (const [id, list] of Object.entries(snap.actions)) actionsByProject.set(id, list);
}

void api.health().then((ok) => {
  online = ok;
  if (ok) void refresh();
});
setInterval(() => void refresh(), 3000);

function pushLog(line: string) {
  log.unshift(line);
  seedLog.replaceChildren(
    ...log.slice(0, 12).map((l) => {
      const li = document.createElement('li');
      li.textContent = l;
      return li;
    }),
  );
}

function setLed(color: string) {
  device.style.setProperty('--led', color);
}

const host: Host = {
  projects: () => cache,
  fileSeed: (seed) => {
    seeds.push(seed);
    pushLog(`seed → ${seed.project_id} · "${seed.content}"`);
    void api
      .fileSeed({ content: seed.content, project_id: seed.project_id, tags: seed.tags })
      .then((saved) => {
        pushLog(`saved · ${saved.id}`);
        void refresh();
      })
      .catch((err: Error) => pushLog(`api error · ${err.message}`));
  },
  connect: () => online,
  actions: (projectId) => actionsByProject.get(projectId) ?? [],
  thread: (todoId) => threadsByTodo.get(todoId),
  now: () => Date.now(),
  transcribe: () => CANNED_TRANSCRIPTS[transcriptIdx++ % CANNED_TRANSCRIPTS.length],
  say: (text) => pushLog(`speak · ${text}`),
  led: (color) => setLed(color),
  buzz: () => {
    const btn = document.getElementById('ptt');
    btn?.classList.remove('buzz');
    void btn?.offsetWidth;
    btn?.classList.add('buzz');
  },
};

const os = new DeviceOS(host);
let regions: Region[] = [];

const STORAGE_KEY = 'ptype.appearance';
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) Object.assign(os.appearance, JSON.parse(saved));
} catch {
  /* ignore */
}

const nameInput = document.getElementById('name') as HTMLInputElement | null;
if (nameInput) {
  nameInput.value = os.appearance.name;
  nameInput.addEventListener('input', () => os.setName(nameInput.value));
}

const promptInput = document.getElementById('prompt') as HTMLInputElement | null;

/** Grounding text so Pip can answer about the user's actual projects. */
function projectContext(): string {
  return cache
    .map((p) => {
      const pr = progressOf(p);
      return `- ${p.title}: ${Math.round(pr.fraction * 100)}% done, ${pr.timely} timely, ${pr.overdue} overdue`;
    })
    .join('\n');
}

function submitPrompt() {
  if (!promptInput) return;
  const text = promptInput.value.trim();
  if (!text) return;
  promptInput.value = '';
  pushLog(`ask · "${text}"`);
  os.ask(text);
  api
    .streamPrompt(text, (token) => os.token(token), { name: os.appearance.name, context: projectContext() })
    .then((full) => {
      os.done();
      pushLog(`llm · ${full.slice(0, 80)}${full.length > 80 ? '…' : ''}`);
    })
    .catch((err: Error) => {
      os.done();
      pushLog(`llm error · ${err.message}`);
    });
}
if (promptInput) {
  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitPrompt();
    }
  });
}
document.getElementById('ask')?.addEventListener('click', submitPrompt);

function runContinue() {
  const thread = os.activeThread;
  if (!thread) return;
  pushLog(`continue · ${thread.title}`);
  os.threadBegin();
  api
    .run(thread.todo_id)
    .then(({ thread: updated, snapshot }) => {
      applySnapshot(snapshot);
      os.setThread(updated);
      pushLog(`agent · ran “${updated.title}”`);
    })
    .catch((err: Error) => pushLog(`agent error · ${err.message}`))
    .finally(() => os.threadDone());
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(os.appearance));
}
let snapshot = JSON.stringify(os.appearance);

let last = performance.now();
function frame(now: number) {
  let dt = now - last;
  last = now;
  if (dt > 100) dt = 100;

  os.tick(dt);
  const f = os.render();
  regions = f.regions;
  renderFrame(ctx, f, now / 1000);

  debug.dataset.screen = os.state;
  debug.dataset.mark = os.mark;
  debug.dataset.focused = String(os.focused);
  debug.dataset.seeds = String(seeds.length);
  debug.dataset.seedCount = String(os.seedCount);
  debug.dataset.regions = String(f.regions.length);
  debug.dataset.palette = os.appearance.palette;
  debug.dataset.eyes = os.appearance.eyes;
  debug.dataset.name = os.appearance.name;
  debug.dataset.online = String(online);
  debug.dataset.projects = String(cache.length);
  debug.dataset.streaming = String(os.streaming);
  debug.dataset.answer = String(os.answer.length);
  debug.dataset.thread = os.activeThread?.todo_id ?? '';
  debug.dataset.scroll = String(Math.round(os.scrollY));
  debug.dataset.tooltip = os.tooltip;

  window.__regions = f.regions;
  window.__appearance = os.appearance;
  window.__online = online;

  const snap = JSON.stringify(os.appearance);
  if (snap !== snapshot) {
    snapshot = snap;
    persist();
    if (nameInput && nameInput.value !== os.appearance.name) nameInput.value = os.appearance.name;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const ptt = document.getElementById('ptt') as HTMLButtonElement;
ptt.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  os.press();
});
const up = () => os.release();
ptt.addEventListener('pointerup', up);
ptt.addEventListener('pointerleave', up);

// Push-to-talk on the keyboard: hold V (was Space, which collided with typing).
// Ignored whenever focus is in an editable field or a modifier is held.
const PTT_KEY = 'KeyV';
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}
window.addEventListener('keydown', (e) => {
  if (e.code !== PTT_KEY || e.repeat) return;
  if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault();
  os.press();
});
window.addEventListener('keyup', (e) => {
  if (e.code === PTT_KEY) os.release();
});

canvas.addEventListener('click', (e) => {
  const box = canvas.getBoundingClientRect();
  const x = ((e.clientX - box.left) / box.width) * SCREEN;
  const y = ((e.clientY - box.top) / box.height) * SCREEN;
  const hit = [...regions].reverse().find((g) => x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h);
  if (!hit) return;
  if (hit.id === 'continue') {
    runContinue();
    return;
  }
  os.action(hit.id);
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    os.scrollBy(e.deltaY * 0.8);
  },
  { passive: false },
);

function regionAt(clientX: number, clientY: number) {
  const box = canvas.getBoundingClientRect();
  const x = ((clientX - box.left) / box.width) * SCREEN;
  const y = ((clientY - box.top) / box.height) * SCREEN;
  return [...regions].reverse().find((g) => x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h);
}

canvas.addEventListener('mousemove', (e) => {
  const hit = regionAt(e.clientX, e.clientY);
  const id = hit?.id ?? null;
  canvas.style.cursor = hit ? 'pointer' : 'default';
  os.hover(id && id.startsWith('act:') ? id : null);
});
canvas.addEventListener('mouseleave', () => os.hover(null));

declare global {
  interface Window {
    __os: DeviceOS;
    __seeds: Seed[];
    __regions: Region[];
    __appearance: import('../os').PipAppearance;
    __online: boolean;
  }
}
window.__os = os;
window.__seeds = seeds;
window.__regions = regions;
window.__appearance = os.appearance;
window.__online = online;
