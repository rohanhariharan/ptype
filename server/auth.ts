import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { Store } from './store';

/**
 * Sign-in with GitHub, via the OAuth 2.0 device flow (RFC 8628). The device
 * flow needs no redirect URI and no client secret, which is exactly right for
 * a local, source-free desktop app: the engine asks GitHub for a short code,
 * the user types it in their browser, and the engine polls until it gets a
 * token. The token and the profile live in the local ledger, never leave the
 * box, and can be revoked from GitHub at any time.
 */
const GITHUB = {
  deviceCode: 'https://github.com/login/device/code',
  token: 'https://github.com/login/oauth/access_token',
  user: 'https://api.github.com/user',
  verify: 'https://github.com/login/device',
};

const SCOPE = 'read:user user:email';
const SETTINGS_AUTH = 'auth_github';
const SETTINGS_CLIENT = 'github_client_id';

/** Google, via the loopback redirect flow (a desktop app opens the browser and
 *  Google redirects back to the local engine). */
const GOOGLE = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  user: 'https://openidconnect.googleapis.com/v1/userinfo',
  scope: 'openid email profile',
};
const SETTINGS_AUTH_GOOGLE = 'auth_google';
const SETTINGS_GOOGLE_ID = 'google_client_id';
const SETTINGS_GOOGLE_SECRET = 'google_client_secret';
const googleStates = new Map<string, number>();

/**
 * ptype's own OAuth app. Device flow needs no client secret, so a client id is
 * public and safe to ship; PTYPE_GITHUB_CLIENT_ID overrides it for forks.
 */
const DEFAULT_CLIENT_ID = 'Ov23li3VAU4SpKwsTOO0';

/** The signed-in user, as the console sees them (never includes the token). */
export interface Account {
  provider: string;
  login: string;
  name: string;
  avatar: string;
  email?: string;
  scope: string;
  /** Resolved entitlement tier. */
  plan: string;
  since: number;
  /** Public ptype handle, without the leading @. */
  handle?: string;
}

export interface Provider {
  id: string;
  name: string;
  /** True once a client id has been configured for this provider. */
  configured: boolean;
}

interface Stored {
  provider: string;
  login: string;
  name: string;
  avatar: string;
  email?: string;
  scope: string;
  since: number;
  token: string;
  handle?: string;
}

interface Pending {
  deviceCode: string;
  interval: number;
  expiresAt: number;
}

export interface DeviceStart {
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

export interface PollResult {
  status: 'pending' | 'slow_down' | 'complete' | 'expired' | 'denied' | 'error';
  interval?: number;
  account?: Account;
  error?: string;
}

const pending = new Map<string, Pending>();

// ---- configuration -------------------------------------------------------

/** The GitHub OAuth app's client id: env wins, then the UI, then ptype's own. */
export function clientId(store: Store): string {
  return (process.env.PTYPE_GITHUB_CLIENT_ID || store.getSetting(SETTINGS_CLIENT) || DEFAULT_CLIENT_ID).trim();
}

export function setClientId(store: Store, id: string): void {
  const clean = (id || '').trim();
  if (clean) store.putSetting(SETTINGS_CLIENT, clean);
  else store.delSetting(SETTINGS_CLIENT);
}

export function providers(store: Store): Provider[] {
  return [
    { id: 'github', name: 'GitHub', configured: !!clientId(store) },
    { id: 'google', name: 'Google', configured: !!(googleClientId(store) && googleClientSecret(store)) },
  ];
}

export function googleClientId(store: Store): string {
  return (process.env.PTYPE_GOOGLE_CLIENT_ID || store.getSetting(SETTINGS_GOOGLE_ID) || '').trim();
}

export function googleClientSecret(store: Store): string {
  return (process.env.PTYPE_GOOGLE_CLIENT_SECRET || store.getSetting(SETTINGS_GOOGLE_SECRET) || '').trim();
}

export function setGoogleConfig(store: Store, id: string, secret: string): void {
  const i = (id || '').trim();
  const s = (secret || '').trim();
  if (i) store.putSetting(SETTINGS_GOOGLE_ID, i);
  else store.delSetting(SETTINGS_GOOGLE_ID);
  if (s) store.putSetting(SETTINGS_GOOGLE_SECRET, s);
  else store.delSetting(SETTINGS_GOOGLE_SECRET);
}

// ---- account -------------------------------------------------------------

function stored(store: Store): Stored | undefined {
  const raw = store.getSetting(SETTINGS_AUTH);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Stored;
  } catch {
    return undefined;
  }
}

/** Billing isn't wired yet, so every account resolves to the free "base" tier
 *  for now; entitlement enforcement lands with the subscription decision. */
function planFor(): string {
  return 'base';
}

function storedGoogle(store: Store): Stored | undefined {
  const raw = store.getSetting(SETTINGS_AUTH_GOOGLE);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Stored;
  } catch {
    return undefined;
  }
}

export function account(store: Store): Account | undefined {
  const s = storedGoogle(store) ?? stored(store);
  if (!s) return undefined;
  return {
    provider: s.provider,
    login: s.login,
    name: s.name,
    avatar: s.avatar,
    email: s.email,
    scope: s.scope,
    since: s.since,
    plan: planFor(),
    handle: s.handle || s.login,
  };
}

/** The raw access token, for engine-side API calls. */
export function token(store: Store): string | undefined {
  return (storedGoogle(store) ?? stored(store))?.token;
}

export function signOut(store: Store): void {
  store.delSetting(SETTINGS_AUTH);
  store.delSetting(SETTINGS_AUTH_GOOGLE);
}

// ---- device flow ---------------------------------------------------------

export async function beginDeviceFlow(store: Store): Promise<DeviceStart | { error: string }> {
  const id = clientId(store);
  if (!id) return { error: 'no GitHub client id configured' };
  const res = await fetch(GITHUB.deviceCode, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, scope: SCOPE }),
  });
  const data = (await res.json()) as {
    device_code?: string;
    user_code?: string;
    verification_uri?: string;
    expires_in?: number;
    interval?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.device_code || !data.user_code) {
    return { error: data.error_description || data.error || `github: ${res.status}` };
  }
  const interval = data.interval ?? 5;
  const expiresIn = data.expires_in ?? 900;
  pending.set('github', { deviceCode: data.device_code, interval, expiresAt: Date.now() + expiresIn * 1000 });
  return {
    user_code: data.user_code,
    verification_uri: data.verification_uri ?? GITHUB.verify,
    expires_in: expiresIn,
    interval,
  };
}

/** One poll attempt. The caller waits `interval` seconds between calls. */
export async function pollDeviceFlow(store: Store): Promise<PollResult> {
  const id = clientId(store);
  if (!id) return { status: 'error', error: 'no GitHub client id configured' };
  const p = pending.get('github');
  if (!p) return { status: 'expired' };
  if (Date.now() > p.expiresAt) {
    pending.delete('github');
    return { status: 'expired' };
  }

  const res = await fetch(GITHUB.token, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: id,
      device_code: p.deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    }),
  });
  const data = (await res.json()) as {
    access_token?: string;
    scope?: string;
    interval?: number;
    error?: string;
    error_description?: string;
  };

  if (data.access_token) {
    pending.delete('github');
    const user = await fetchUser(data.access_token);
    const record: Stored = {
      provider: 'github',
      login: user.login,
      name: user.name,
      avatar: user.avatar,
      email: user.email,
      scope: data.scope ?? '',
      since: Date.now(),
      token: data.access_token,
    };
    store.putSetting(SETTINGS_AUTH, JSON.stringify(record));
    return { status: 'complete', account: account(store) };
  }

  switch (data.error) {
    case 'authorization_pending':
      return { status: 'pending', interval: p.interval };
    case 'slow_down': {
      const next = data.interval ?? p.interval + 5;
      p.interval = next;
      return { status: 'slow_down', interval: next };
    }
    case 'expired_token':
    case 'incorrect_device_code':
      pending.delete('github');
      return { status: 'expired' };
    case 'access_denied':
      pending.delete('github');
      return { status: 'denied' };
    default:
      return { status: 'error', error: data.error_description || data.error || `github: ${res.status}` };
  }
}

async function fetchUser(token: string): Promise<{ login: string; name: string; avatar: string; email?: string }> {
  const res = await fetch(GITHUB.user, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'ptype-console',
    },
  });
  const u = (await res.json()) as { login?: string; name?: string; avatar_url?: string; email?: string };
  const login = u.login ?? 'unknown';
  return { login, name: u.name ?? login, avatar: u.avatar_url ?? '', email: u.email };
}

/** Open the verification page in the user's browser (fixed URL, no input). */
export function openVerification(): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', GITHUB.verify] : [GITHUB.verify];
  execFile(cmd, args, () => {});
}

// ---- google (loopback redirect flow) -------------------------------------

function redirectUri(): string {
  return 'http://localhost:8787/api/auth/google/callback';
}

function sanitizeHandle(h: string): string {
  return (h || '').toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_-]/g, '').slice(0, 24);
}

function suggestHandle(name: string, email: string): string {
  const base = (name || email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_]+/g, '').slice(0, 16);
  return base || 'user';
}

export function beginGoogle(store: Store): { url: string } | { error: string } {
  const id = googleClientId(store);
  if (!id) return { error: 'no Google client id configured' };
  const state = randomUUID();
  const now = Date.now();
  for (const [k, v] of googleStates) if (now - v > 600_000) googleStates.delete(k);
  googleStates.set(state, now);
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: GOOGLE.scope,
    state,
    access_type: 'online',
    prompt: 'select_account',
  });
  return { url: `${GOOGLE.auth}?${params.toString()}` };
}

export async function googleCallback(
  store: Store,
  code: string,
  state: string,
): Promise<{ ok: boolean; error?: string; account?: Account }> {
  if (!code || !state || !googleStates.has(state)) return { ok: false, error: 'invalid or expired sign-in' };
  googleStates.delete(state);
  const id = googleClientId(store);
  const secret = googleClientSecret(store);
  if (!id || !secret) return { ok: false, error: 'Google client not configured' };

  const res = await fetch(GOOGLE.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      code,
      client_id: id,
      client_secret: secret,
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code',
    }),
  });
  const data = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    return { ok: false, error: data.error_description || data.error || `google: ${res.status}` };
  }

  const ures = await fetch(GOOGLE.user, { headers: { authorization: `Bearer ${data.access_token}` } });
  const u = (await ures.json()) as { email?: string; name?: string; picture?: string; sub?: string };
  const email = u.email ?? '';
  const name = u.name ?? (email.split('@')[0] || 'user');
  const handle = suggestHandle(name, email);

  const record: Stored = {
    provider: 'google',
    login: handle,
    name,
    avatar: u.picture ?? '',
    email,
    scope: GOOGLE.scope,
    since: Date.now(),
    token: data.access_token,
    handle,
  };
  store.putSetting(SETTINGS_AUTH_GOOGLE, JSON.stringify(record));
  return { ok: true, account: account(store) };
}

/** Change the public @handle on the signed-in account. */
export function setHandle(store: Store, handle: string): Account | undefined {
  const clean = sanitizeHandle(handle);
  if (!clean) return undefined;
  for (const key of [SETTINGS_AUTH_GOOGLE, SETTINGS_AUTH]) {
    const raw = store.getSetting(key);
    if (!raw) continue;
    try {
      const s = JSON.parse(raw) as Stored;
      s.handle = clean;
      s.login = clean;
      store.putSetting(key, JSON.stringify(s));
      return account(store);
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

export function openUrl(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(cmd, args, () => {});
}

export function callbackPage(ok: boolean, message: string): string {
  const title = ok ? 'Signed in to ptype' : 'ptype sign-in failed';
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:-apple-system,system-ui,sans-serif;background:#f7f5ef;color:#111;display:grid;place-items:center;height:100vh;margin:0}main{max-width:420px;text-align:center;padding:32px}h1{font-size:20px;font-weight:600;margin:0 0 8px}p{color:#555;line-height:1.6;margin:0}</style></head><body><main><h1>${title}</h1><p>${message}</p></main><script>setTimeout(function(){window.close()},2500)</script></body></html>`;
}
