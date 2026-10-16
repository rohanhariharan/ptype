import { execFile } from 'node:child_process';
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
  return [{ id: 'github', name: 'GitHub', configured: !!clientId(store) }];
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

export function account(store: Store): Account | undefined {
  const s = stored(store);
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
  };
}

/** The raw access token, for engine-side API calls. */
export function token(store: Store): string | undefined {
  return stored(store)?.token;
}

export function signOut(store: Store): void {
  store.delSetting(SETTINGS_AUTH);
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
