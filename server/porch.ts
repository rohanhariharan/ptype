import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { lookup } from 'node:dns/promises';
import type { Store } from './store';
import { account } from './auth';

/**
 * Porch is the room guests join from the local network: they open
 * typecode.local, ask to join, and the host lets them in from the desktop app.
 *
 * Two listeners are involved and they are deliberately different:
 *
 *  - The engine API stays on loopback. It owns the host identity, the signing
 *    secret and the lobby state.
 *  - This module opens a second, LAN-facing server that serves only the join
 *    page and the host link. It can never read projects, chats or files.
 *
 * The host secret never leaves the engine. `/host?uuid=…` proves possession of
 * the host id and gets back a signed cookie; the signature is computed from a
 * key that no endpoint ever returns.
 */

const SETTING_HOST_ID = 'porch_host_id';
const SETTING_SECRET = 'porch_secret';
const HOST_COOKIE = 'porch_host';
const GUEST_COOKIE = 'porch_guest';

export interface PorchRequest {
  id: string;
  handle: string;
  initials: string;
  hue: number;
  at: number;
  status: 'pending' | 'allowed' | 'denied' | 'expired';
  /** Set when the host answered, so the guest page can stop waiting. */
  answeredAt?: number;
}

export interface Room {
  open: boolean;
  since: number;
}

export interface PorchHost {
  handle: string;
  initials: string;
  hue: number;
}

export interface PorchState {
  enabled: boolean;
  /** The host's own face, so the tab bar can show the whole room. */
  host: PorchHost;
  /** The id the host link carries. Public by design; the secret is not. */
  hostId: string;
  room: Room;
  pending: PorchRequest[];
  guests: PorchRequest[];
  url: string | null;
  hostUrl: string | null;
  /** What this Porch calls itself on the network. */
  roomName: string;
  /** The names this host could claim, and which one it took. */
  name: string | null;
  /** Knocks waiting for this machine to answer. */
  outbound: { host: string; room: string; status: string } | null;
}

const state: {
  room: Room;
  requests: Map<string, PorchRequest>;
  server: Server | null;
  port: number | null;
  mdns: ReturnType<typeof spawn> | null;
  /** The mDNS name this host claimed, e.g. "typecode2". */
  name: string | null;
} = {
  room: { open: true, since: Date.now() },
  requests: new Map(),
  server: null,
  port: null,
  mdns: null,
  name: null,
};

/** A knock this machine sent to someone else's Porch. */
interface Outbound {
  url: string;
  address: string;
  port: number;
  id: string;
  host: string;
  room: string;
  at: number;
}
let outbound: Outbound | null = null;

const SETTING_ROOM = 'porch_room_name';

// ---- identity ------------------------------------------------------------

/**
 * Who the host is. The signed-in account's id when there is one, otherwise a
 * uuid minted for this machine. Either way it is the value a host link carries.
 */
export function hostId(store: Store): string {
  const signedIn = account(store)?.id;
  if (signedIn) return signedIn;
  const saved = store.getSetting(SETTING_HOST_ID);
  if (saved) return saved;
  const minted = randomUUID();
  store.putSetting(SETTING_HOST_ID, minted);
  return minted;
}

/** The signing key. Never returned by any route, never written to a page. */
function secret(store: Store): Buffer {
  const saved = store.getSetting(SETTING_SECRET);
  if (saved) return Buffer.from(saved, 'hex');
  const bytes = randomBytes(32);
  store.putSetting(SETTING_SECRET, bytes.toString('hex'));
  return bytes;
}

function sign(store: Store, purpose: string, value: string): string {
  return createHmac('sha256', secret(store)).update(`${purpose}:${value}`).digest('hex');
}

function same(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** True when the supplied uuid is this engine's host id. */
export function isHost(store: Store, uuid: string): boolean {
  const id = hostId(store);
  return !!uuid && same(uuid.trim(), id);
}

export function hostCookie(store: Store): string {
  return `${HOST_COOKIE}=${sign(store, 'host', hostId(store))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

// ---- the room's name -----------------------------------------------------

/** What this Porch calls itself. Discovery lists it next to the host. */
export function roomName(store: Store): string {
  const saved = store.getSetting(SETTING_ROOM);
  if (saved) return saved;
  const acct = account(store);
  const who = acct?.name || acct?.handle || acct?.login;
  return who ? `${who}’s Porch` : 'Porch';
}

export function setRoomName(store: Store, name: string): string {
  const clean = (name || '').trim().slice(0, 40);
  if (clean) store.putSetting(SETTING_ROOM, clean);
  else store.delSetting(SETTING_ROOM);
  return roomName(store);
}

// ---- lobby ---------------------------------------------------------------

function initialsOf(handle: string): string {
  const clean = (handle || '?').replace(/^@+/, '');
  const parts = clean.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || '?';
}

function hueOf(handle: string): number {
  let h = 0;
  for (const ch of handle || '') h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function lobby(): PorchState {
  const all = [...state.requests.values()];
  const pending = all.filter((r) => r.status === 'pending').sort((a, b) => a.at - b.at);
  const guests = all.filter((r) => r.status === 'allowed').sort((a, b) => a.at - b.at);
  return {
    enabled: !!state.server,
    host: { handle: '', initials: '', hue: 0 },
    hostId: '',
    room: state.room,
    pending,
    guests,
    url: state.port && state.name ? `http://${state.name}.local:${state.port}` : null,
    hostUrl: null,
    roomName: 'Porch',
    name: state.name,
    outbound: null,
  };
}

export function porchState(store: Store): PorchState {
  const base = lobby();
  const acct = account(store);
  const handle = acct?.handle || acct?.login || 'you';
  return {
    ...base,
    host: { handle, initials: initialsOf(handle), hue: hueOf(handle) },
    hostId: hostId(store),
    hostUrl: base.url ? `${base.url}/host?uuid=${hostId(store)}` : null,
    roomName: roomName(store),
    outbound: outbound ? { host: outbound.host, room: outbound.room, status: outboundStatus } : null,
  };
}

/** A guest asks to join. One live request per handle. */
export function requestJoin(handle: string): { ok: true; id: string } | { ok: false; error: string } {
  const clean = (handle || '').trim().replace(/^@+/, '').slice(0, 24);
  if (!clean) return { ok: false, error: 'Pick a handle so the host knows who is knocking.' };
  if (!state.room.open) return { ok: false, error: 'This Porch is closed right now.' };
  const existing = [...state.requests.values()].find(
    (r) => r.handle.toLowerCase() === clean.toLowerCase() && r.status !== 'denied' && r.status !== 'expired',
  );
  if (existing) return { ok: true, id: existing.id };
  const id = randomUUID();
  state.requests.set(id, {
    id,
    handle: clean,
    initials: initialsOf(clean),
    hue: hueOf(clean),
    at: Date.now(),
    status: 'pending',
  });
  return { ok: true, id };
}

export function decide(id: string, allow: boolean): boolean {
  const request = state.requests.get(id);
  if (!request || request.status !== 'pending') return false;
  request.status = allow ? 'allowed' : 'denied';
  request.answeredAt = Date.now();
  return true;
}

export function kick(id: string): boolean {
  const request = state.requests.get(id);
  if (!request || request.status !== 'allowed') return false;
  request.status = 'denied';
  request.answeredAt = Date.now();
  return true;
}

export function closeRoom(open: boolean): Room {
  state.room = { open, since: Date.now() };
  if (!open) {
    // Closing ends everyone's session, which is the honest reading of "close".
    for (const request of state.requests.values()) {
      if (request.status === 'pending') {
        request.status = 'expired';
        request.answeredAt = Date.now();
      }
    }
  }
  return state.room;
}

export function statusOf(id: string): PorchRequest | undefined {
  const request = state.requests.get(id);
  if (!request) return undefined;
  // A request nobody answered stops being pending after two minutes.
  if (request.status === 'pending' && Date.now() - request.at > 120_000) {
    request.status = 'expired';
    request.answeredAt = Date.now();
  }
  return request;
}

// ---- pages ---------------------------------------------------------------

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value: string): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch);
}

const PAGE_STYLE = `
  :root { color-scheme: light dark; --bg:#f6f4ee; --bg-2:#ece8de; --ink:#111; --muted:#4a4a4a; --faint:#8b8b86; --accent:#ff5b2e; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#1b1c1f; --bg-2:#222429; --ink:#eef1f6; --muted:#9aa4b4; --faint:#616b7c; }
  }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; padding:28px; background:var(--bg); color:var(--ink);
         font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif; -webkit-font-smoothing:antialiased; }
  main { width:min(400px,100%); }
  .mark { display:grid; grid-template-columns:repeat(3,6px); grid-template-rows:repeat(3,6px); gap:3px; margin-bottom:30px; }
  .mark i { display:block; border-radius:1px; background:var(--ink); opacity:.12; }
  .mark i:nth-child(1){opacity:.9} .mark i:nth-child(5){opacity:.45} .mark i:nth-child(8){opacity:.28}
  h1 { margin:0; font-family:"Libre Baskerville",Georgia,serif; font-weight:400; font-size:31px; line-height:1.15; letter-spacing:-.024em; }
  p.lede { margin:11px 0 0; color:var(--muted); font-size:13px; line-height:1.6; }
  form { margin-top:26px; display:grid; gap:8px; }
  label { color:var(--faint); font-size:11px; }
  .handle { display:flex; align-items:center; gap:2px; padding:0 14px; border-radius:10px; background:var(--bg-2); }
  .handle span { color:var(--faint); font-size:13.5px; }
  .handle input { flex:1; min-width:0; padding:12px 0; border:0; outline:none; background:none; color:var(--ink); font:13.5px inherit; }
  button { appearance:none; width:100%; min-height:42px; padding:0 14px; border:0; border-radius:10px; font:13px inherit; cursor:pointer;
           background:var(--ink); color:var(--bg); }
  button.ghost { background:transparent; border:1px solid currentColor; color:var(--muted); }
  button:disabled { opacity:.45; cursor:default; }
  .avatar { width:38px; height:38px; border-radius:999px; display:grid; place-items:center; font-size:12px; font-weight:500;
            color:#111; background:#eee; letter-spacing:.02em; }
  .row { display:flex; align-items:center; gap:11px; margin-top:22px; }
  .row small { display:block; color:var(--faint); font-size:11px; margin-top:2px; }
  .note { margin:16px 0 0; color:var(--faint); font-size:11.5px; line-height:1.55; }
  .big { margin:22px 0 0; color:var(--muted); font-size:13px; line-height:1.6; }
  .foot { margin-top:34px; color:var(--faint); font-size:10.5px; letter-spacing:.04em; }
  .mono { font-variant-numeric:tabular-nums; letter-spacing:.06em; }
`;

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Typecode</title><style>${PAGE_STYLE}</style></head>
<body><main>
<div class="mark" aria-hidden="true">${'<i></i>'.repeat(9)}</div>
${body}
<div class="foot">typecode.local · local network</div>
</main></body></html>`;
}

function readBody(req: IncomingMessage): Promise<URLSearchParams> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 8_000) req.destroy();
    });
    req.on('end', () => resolve(new URLSearchParams(raw)));
  });
}

function guestsPage(): string {
  const all = [...state.requests.values()].filter((r) => r.status === 'allowed');
  if (!all.length) return '';
  return `<div style="margin-top:26px">${all
    .map(
      (g) => `<div class="row">
        <span class="avatar" style="background:hsl(${g.hue} 62% 82%)">${esc(g.initials)}</span>
        <span><strong style="font-weight:500">@${esc(g.handle)}</strong><small>in the Porch</small></span>
      </div>`,
    )
    .join('')}</div>`;
}

function joinPage(store: Store, error?: string): string {
  const acct = account(store);
  const who = acct?.handle || acct?.login || '';
  if (!state.room.open) {
    return page(
      'Porch closed',
      `<h1>This Porch is closed</h1>
       <p class="big">${who ? `@${esc(who)} is` : 'The host is'} not taking guests right now. Try again later.</p>`,
    );
  }
  return page(
    who ? `Join @${who}` : 'Join the Porch',
    `<h1>${who ? `Ask to join @${esc(who)}’s Porch` : 'Ask to join this Porch'}</h1>
     <p class="lede">A handle is all the host sees. Nothing on this machine opens until they let you in.</p>
     <form method="POST" action="/join">
       <label for="handle">Handle</label>
       <div class="handle"><span>@</span><input id="handle" name="handle" placeholder="sam" autocomplete="off" spellcheck="false" maxlength="24" required autofocus></div>
       <button type="submit">Ask to join</button>
     </form>
     ${error ? `<p class="note" style="color:var(--accent)">${esc(error)}</p>` : ''}
     <p class="note">The host gets a knock with your handle and either lets you in or not. No account is needed to ask.</p>`,
  );
}

function waitPage(id: string): string {
  return page(
    'Waiting',
    `<h1>Knocking…</h1>
     <p class="lede">Waiting for the host to answer. This page updates on its own.</p>
     <p id="note" class="note">You can close this tab; the knock is withdrawn if nobody answers.</p>
     <script>
       const id = ${JSON.stringify(id)};
       async function tick() {
         try {
           const r = await fetch('/status?id=' + encodeURIComponent(id), { cache: 'no-store' });
           const s = await r.json();
           if (s.status === 'allowed') {
             document.querySelector('h1').textContent = 'You are in';
             document.querySelector('.lede').textContent = 'The host let you in. This is where the room will appear.';
             document.getElementById('note').textContent = 'Rooms are not built yet — this is the lobby.';
             return;
           }
           if (s.status === 'denied' || s.status === 'expired') {
             document.querySelector('h1').textContent = s.status === 'denied' ? 'Not this time' : 'No answer';
             document.querySelector('.lede').textContent =
               s.status === 'denied' ? 'The host did not let you in.' : 'The host did not answer. Try again.';
             document.getElementById('note').textContent = '';
             return;
           }
         } catch (e) { /* keep waiting */ }
         setTimeout(tick, 1200);
       }
       tick();
     </script>`,
  );
}

function hostPage(store: Store, verified: boolean): string {
  const acct = account(store);
  const who = acct?.handle || acct?.login || '';
  if (!verified) {
    return page(
      'Not the host',
      `<h1>This link is not the host link</h1>
       <p class="big">A host link carries the id of the machine that owns this Porch. This one does not match, so it grants nothing.</p>
       <p class="note">Open the Porch from Typecode on the host machine to get the current link.</p>`,
    );
  }
  const pending = [...state.requests.values()].filter((r) => r.status === 'pending');
  return page(
    'Host',
    `<h1>You’re the host</h1>
     <p class="lede">This browser can act for ${who ? `@${esc(who)}` : 'this machine'} on the Porch.</p>
     <p class="big">${state.room.open ? 'The Porch is open.' : 'The Porch is closed.'}</p>
     ${guestsPage()}
     <p class="note">${
       pending.length ? `${pending.length} waiting for an answer in the app.` : 'Nobody is knocking right now.'
     } Moderation lives in the app; this page only proves who the host is.</p>`,
  );
}

// ---- names on the network ------------------------------------------------

/** typecode0 … typecode9. The first one nobody answers for is ours. */
export const NAMES = Array.from({ length: 10 }, (_, i) => `typecode${i}`);

function porchPort(): number {
  return Number(process.env.PORCH_PORT ?? 8788);
}

function bindAddress(): string {
  return process.env.PORCH_BIND ?? '0.0.0.0';
}

/** Where another Porch might be listening. 8788 in the wild; a test may widen. */
function nearbyPorts(): number[] {
  const raw = process.env.PORCH_NEARBY_PORTS;
  const ports = raw ? raw.split(',').map(Number).filter((n) => !!n) : [porchPort()];
  return ports.length ? ports : [8788];
}

/**
 * Every address a name answers with, deduped.
 *
 * getaddrinfo runs on libuv's thread pool, and a busy engine can make an mDNS
 * lookup take longer than a fresh process would — so the budget is generous and
 * a miss is retried once before the name is written off.
 */
/**
 * macOS resolves .local through mDNSResponder, and getaddrinfo on libuv's
 * thread pool is intermittently wrong about those names — it reports a name
 * that exists as missing. The system's own cache tool answers reliably, so it
 * is the fallback before we decide a name is free.
 */
function systemLookup(host: string): Promise<string[]> {
  return new Promise((resolve) => {
    execFile('dscacheutil', ['-q', 'host', '-a', `name=${host}`], { timeout: 2500 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const found = [...stdout.matchAll(/ip_address:\s*(\S+)/g)].map((m) => m[1]);
      resolve([...new Set(found)]);
    });
  });
}

async function addresses(host: string, ms = 2500): Promise<string[]> {
  const once = async (budget: number) => {
    const all = lookup(host, { all: true }).then(
      (list) => list.map((entry) => entry.address),
      () => [] as string[],
    );
    const timer = new Promise<string[]>((resolve) => setTimeout(() => resolve([]), budget));
    return [...new Set(await Promise.race([all, timer]))];
  };
  const first = await once(ms);
  if (first.length) return first;
  const second = await once(1200);
  if (second.length) return second;
  return process.platform === 'darwin' ? systemLookup(host) : [];
}

/**
 * GET/POST a .local host by address. Bonjour hands back several duplicate
 * records for one name and undici is unreliable with them, so the name is
 * resolved once here and the request goes to the address directly.
 */
async function talk(
  list: string[],
  port: number,
  path: string,
  init?: RequestInit & { timeout?: number },
): Promise<Response | null> {

  for (const address of list) {
    try {
      return await fetch(`http://${address}:${port}${path}`, {
        ...init,
        signal: AbortSignal.timeout(init?.timeout ?? 2500),
      });
    } catch {
      /* try the next address */
    }
  }
  return null;
}

async function reach(
  host: string,
  port: number,
  path: string,
  init?: RequestInit & { timeout?: number },
): Promise<Response | null> {
  const list = await addresses(host);
  if (list.length) {
    const viaAddress = await talk(list, port, path, init);
    if (viaAddress) return viaAddress;
  }
  // Last resort: let the HTTP client resolve the name itself.
  try {
    return await fetch(`http://${host}:${port}${path}`, {
      ...init,
      signal: AbortSignal.timeout(init?.timeout ?? 2500),
    });
  } catch {
    return null;
  }
}

/** True when another host is already answering for this name. */
async function nameTaken(name: string): Promise<boolean> {
  if (!(await addresses(`${name}.local`)).length) return false;
  // It resolves. A stale cache can outlive its host, so ask before giving up.
  // 8788 is always tried: a host running on a test port must still see the
  // Porch on the standard one, or it would claim a name already in use.
  for (const port of [...new Set([8788, ...nearbyPorts()])]) {
    const res = await reach(`${name}.local`, port, '/api/porch/hello', { timeout: 1200 });
    if (res?.ok) return true;
  }
  return false;
}

export interface Nearby {
  name: string;
  host: string;
  room: string;
  url: string;
}

/**
 * Everyone else's Porch that answers on this network.
 *
 * Names are resolved in parallel and only the ones that resolve are asked, so
 * discovery costs one round of DNS instead of nine sequential misses. Results
 * are cached briefly: the Online tab asks on open, and a person may look twice.
 */
let nearbyCache: { at: number; rooms: Nearby[] } | null = null;

/** The Bonjour service type a Porch advertises. */
const SERVICE_TYPE = '_typecode._tcp';

/**
 * Ask Bonjour what is out there. One browse returns every Porch on the link,
 * which is what the ten-name DNS scan was approximating badly: a name that
 * doesn't resolve costs nothing here because it is never asked.
 */
function browsePorches(): Promise<{ instance: string }[]> {
  return new Promise((resolve) => {
    let out = '';
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn('dns-sd', ['-B', SERVICE_TYPE, 'local'], { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return resolve([]);
    }
    const finish = () => {
      child.kill();
      const found: { instance: string }[] = [];
      for (const line of out.split('\n')) {
        // "12:34:56.789  Add  3  4 local.  _typecode._tcp.  Typecode typecode1"
        const match = line.match(/^\s*[\d:.]+\s+Add\s+\d+\s+\d+\s+\S+\s+_typecode\._tcp\.\s+(.+?)\s*$/);
        if (match) found.push({ instance: match[1] });
      }
      resolve(found);
    };
    child.stdout?.on('data', (chunk) => {
      out += chunk.toString();
    });
    child.on('error', () => resolve([]));
    setTimeout(finish, 900);
  });
}

/** Resolve one instance to the host and port it answers on. */
function resolveService(instance: string): Promise<{ host: string; port: number } | null> {
  return new Promise((resolve) => {
    let out = '';
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn('dns-sd', ['-L', instance, SERVICE_TYPE, 'local'], { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return resolve(null);
    }
    const finish = () => {
      child.kill();
      // "Studio._typecode._tcp.local. can be reached at typecode1.local.:8788"
      const match = out.match(/can be reached at ([^\s:]+?)\.?:(\d+)/);
      resolve(match ? { host: match[1], port: Number(match[2]) } : null);
    };
    child.stdout?.on('data', (chunk) => {
      out += chunk.toString();
    });
    child.on('error', () => resolve(null));
    setTimeout(finish, 700);
  });
}

export async function nearby(fresh = false): Promise<Nearby[]> {
  if (!fresh && nearbyCache && Date.now() - nearbyCache.at < 8000) return nearbyCache.rooms;

  const found: Nearby[] = [];
  const seen = new Set<string>();

  const accept = async (host: string, port: number, list: string[]) => {
    const res = await talk(list.length ? list : [host], port, '/api/porch/hello', { timeout: 2000 });
    if (!res?.ok) return;
    const data = (await res.json()) as { name?: string; host?: string; room?: string; open?: boolean };
    // The room must be open and must claim the name we asked for, or a stale
    // record would put a room on the list that isn't really there.
    if (!data.name || data.name === state.name || seen.has(data.name)) return;
    if (data.open === false) return;
    seen.add(data.name);
    found.push({
      name: data.name,
      host: data.host || 'someone',
      room: data.room || 'Porch',
      url: `http://${data.name}.local:${port}`,
    });
  };

  // Bonjour first: one browse lists every Porch on the link.
  if (process.platform === 'darwin' && process.env.PORCH_MDNS !== '0') {
    const instances = await browsePorches();
    await Promise.all(
      instances.map(async ({ instance }) => {
        const target = await resolveService(instance);
        if (!target) return;
        await accept(target.host, target.port, await addresses(target.host));
      }),
    );
  }

  // Fallback for anywhere Bonjour isn't answering: walk the names.
  if (!found.length) {
    const ports = nearbyPorts();
    const names = NAMES.filter((name) => name !== state.name);
    const resolved = await Promise.all(
      names.map(async (name) => ({ name, list: await addresses(`${name}.local`) })),
    );
    const jobs = resolved.flatMap(({ name, list }) =>
      list.length ? ports.map((port) => ({ name, list, port })) : [],
    );
    const worker = async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        await accept(job.name, job.port, job.list);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, Math.max(1, jobs.length)) }, worker));
  }

  nearbyCache = { at: Date.now(), rooms: found };
  return found;
}

// ---- knocking on someone else's Porch ------------------------------------

let outboundStatus = 'pending';
let outboundTimer: ReturnType<typeof setTimeout> | null = null;

function watchOutbound(): void {
  if (outboundTimer) clearTimeout(outboundTimer);
  const tick = async () => {
    const current = outbound;
    if (!current) return;
    if (Date.now() - current.at > 180_000) {
      outboundStatus = 'expired';
      return;
    }
    try {
      const res = await reach(current.address, current.port, `/status?id=${encodeURIComponent(current.id)}`, {
        timeout: 2000,
      });
      if (res?.ok) {
        const data = (await res.json()) as { status?: string };
        outboundStatus = data.status || 'pending';
      }
    } catch {
      /* the other Porch is restarting — keep waiting */
    }
    if (outbound && (outboundStatus === 'pending' || outboundStatus === 'unknown')) {
      outboundTimer = setTimeout(() => void tick(), 1500);
    }
  };
  outboundTimer = setTimeout(() => void tick(), 800);
}

/** Ask another Porch to let this machine in. The host sees a knock. */
export async function joinRemote(store: Store, url: string): Promise<{ ok: boolean; error?: string }> {
  let target: URL;
  try {
    target = new URL((url || '').replace(/\/+$/, ''));
  } catch {
    return { ok: false, error: 'No Porch address.' };
  }
  const host = target.hostname;
  const port = Number(target.port || 8788);

  const helloRes = await reach(host, port, '/api/porch/hello', { timeout: 2500 });
  if (!helloRes?.ok) return { ok: false, error: 'That Porch did not answer.' };
  const hello = (await helloRes.json()) as { host?: string; room?: string; name?: string };

  const acct = account(store);
  const handle = acct?.handle || acct?.login || 'guest';
  const joinRes = await reach(host, port, '/join', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ handle }),
    redirect: 'manual',
    timeout: 2500,
  });
  if (!joinRes) return { ok: false, error: 'The knock did not reach them.' };
  const id = new URL(joinRes.headers.get('location') || '', `${target.origin}/`).searchParams.get('id');
  if (!id) return { ok: false, error: 'That Porch refused the knock.' };

  outbound = {
    url: target.origin,
    address: host,
    port,
    id,
    host: hello.host || 'the host',
    room: hello.room || 'Porch',
    at: Date.now(),
  };
  outboundStatus = 'pending';
  watchOutbound();
  return { ok: true };
}

export function cancelOutbound(): void {
  outbound = null;
  outboundStatus = 'pending';
  if (outboundTimer) clearTimeout(outboundTimer);
}

// ---- the LAN listener ----------------------------------------------------

function lanAddress(): string {
  const nets = networkInterfaces();
  for (const name of ['en0', 'en1', 'eth0', 'wlan0']) {
    const found = (nets[name] || []).find((n) => n.family === 'IPv4' && !n.internal);
    if (found) return found.address;
  }
  for (const entries of Object.values(nets)) {
    const found = (entries || []).find((n) => n.family === 'IPv4' && !n.internal);
    if (found) return found.address;
  }
  return '';
}

/** Claim typecode.local over Bonjour so guests don't need an IP. */
function registerMdns(name: string, port: number): void {
  // PORCH_IP exists so a test can advertise loopback; on a real network the
  // address comes from the interface itself.
  const ip = process.env.PORCH_IP || lanAddress();
  if (!ip) return;
  try {
    const child = spawn('dns-sd', ['-P', `Typecode ${name}`, SERVICE_TYPE, 'local', String(port), `${name}.local`, ip], {
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
    state.mdns = child;
  } catch {
    /* Bonjour is optional; the address still works */
  }
}

/** Bind the listener for a claimed name. Resolves once it is accepting. */
function startListener(store: Store, port: number, name: string): Promise<void> {
  const server = createServer((req, res) => {
    void handleLan(store, req, res).catch((err) => {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(`porch: ${(err as Error).message}`);
    });
  });
  return new Promise<void>((resolve, reject) => {
    const fail = (err: Error) => reject(err);
    server.once('error', fail);
    server.listen(port, bindAddress(), () => {
      server.off('error', fail);
      server.on('error', (err) => console.error(`porch: ${(err as Error).message}`));
      state.server = server;
      state.port = port;
      state.name = name;
      // Claim the name so a guest never needs an IP.
      if (process.env.PORCH_MDNS !== '0') registerMdns(name, port);
      console.log(`porch on http://${name}.local:${port}`);
      resolve();
    });
  });
}

/**
 * Open a Porch at the first free name: typecode0, then 1, then 2 … A name that
 * still answers belongs to someone else; the first one that does not is ours.
 * This is how several Porches share one network without a coordinator.
 */
export async function startPorch(store: Store, port = porchPort()): Promise<void> {
  if (state.server) return;
  for (const name of NAMES) {
    if (await nameTaken(name)) continue;
    try {
      await startListener(store, port, name);
      return;
    } catch (err) {
      // Port taken by something that is not a Porch — stop, don't guess.
      throw err;
    }
  }
  throw new Error('Every Porch name on this network is taken (typecode0–9).');
}

async function handleLan(store: Store, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://typecode.local');
  const send = (code: number, type: string, body: string, headers: Record<string, string> = {}) => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
    res.end(body);
  };

  // What discovery reads: who is here, what the room is called, whether to knock.
  if (req.method === 'GET' && url.pathname === '/api/porch/hello') {
    const acct = account(store);
    return send(
      200,
      'application/json',
      JSON.stringify({
        v: 1,
        name: state.name,
        host: acct?.handle || acct?.login || 'someone',
        room: roomName(store),
        open: state.room.open,
        port: state.port,
      }),
    );
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/join')) {
    return send(200, 'text/html; charset=utf-8', joinPage(store));
  }

  if (req.method === 'POST' && url.pathname === '/join') {
    const form = await readBody(req);
    const result = requestJoin(form.get('handle') ?? '');
    if (!result.ok) return send(400, 'text/html; charset=utf-8', joinPage(store, result.error));
    return send(303, 'text/plain', 'see /wait', { location: `/wait?id=${encodeURIComponent(result.id)}` });
  }

  if (req.method === 'GET' && url.pathname === '/wait') {
    return send(200, 'text/html; charset=utf-8', waitPage(url.searchParams.get('id') ?? ''));
  }

  if (req.method === 'GET' && url.pathname === '/status') {
    const request = statusOf(url.searchParams.get('id') ?? '');
    if (!request) return send(404, 'application/json', JSON.stringify({ status: 'missing' }));
    return send(200, 'application/json', JSON.stringify({ status: request.status, handle: request.handle }));
  }

  if (req.method === 'GET' && url.pathname === '/host') {
    const uuid = url.searchParams.get('uuid') ?? '';
    const verified = isHost(store, uuid);
    // A verified link leaves a signed cookie so the rest of the host console
    // does not have to carry the id around in every URL.
    return send(200, 'text/html; charset=utf-8', hostPage(store, verified), verified ? { 'set-cookie': hostCookie(store) } : {});
  }

  return send(404, 'text/plain', 'not found');
}

/** Stop the LAN listener (used by tests and when Porch is switched off). */
export function stopPorch(): void {
  state.server?.close();
  state.server = null;
  state.port = null;
  state.name = null;
  state.mdns?.kill();
  state.mdns = null;
}

export const PORCH_COOKIE = { host: HOST_COOKIE, guest: GUEST_COOKIE };
