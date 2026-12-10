import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
/** Live sign-ins, keyed by the `state` we sent. The PKCE verifier rides along
 *  so the callback can prove it holds the secret it started with. */
const googleStates = new Map<string, { at: number; verifier: string }>();

/**
 * The outcome of the last loopback sign-in. The callback lands in a browser
 * tab, so without this the app can only wait and hope — it would sit on
 * "waiting" for two minutes and then say "timed out" whatever actually
 * happened. With it, the app shows the real answer the moment it exists.
 */
export interface GoogleOutcome {
  status: 'idle' | 'pending' | 'ok' | 'error';
  at: number;
  error?: string;
  account?: Account;
}

let googleOutcome: GoogleOutcome = { status: 'idle', at: 0 };

export function googleResult(): GoogleOutcome {
  // A pending flow that was abandoned stops claiming to be pending.
  if (googleOutcome.status === 'pending' && Date.now() - googleOutcome.at > 600_000) {
    return { status: 'idle', at: googleOutcome.at };
  }
  return googleOutcome;
}

/**
 * ptype's own Desktop OAuth client. Desktop clients are public clients: the
 * id is not a secret and a secret would protect nothing, so the engine uses
 * PKCE instead and ships only the id. Override with
 * PTYPE_GOOGLE_CLIENT_ID (env wins over the UI).
 */
const DEFAULT_GOOGLE_ID = '502960491628-euobk8b0vf3n296174sfv61ene87gjc7.apps.googleusercontent.com';

/**
 * ptype's own OAuth app. Device flow needs no client secret, so a client id is
 * public and safe to ship; PTYPE_GITHUB_CLIENT_ID overrides it for forks.
 */
const DEFAULT_CLIENT_ID = 'Ov23li3VAU4SpKwsTOO0';

/** The signed-in user, as the console sees them (never includes the token). */
export interface Account {
  /** Stable identity minted on first sign-in. Porch keys on this, not on the
   *  handle, so renaming yourself breaks nothing. */
  id: string;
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
  id?: string;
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
    // PKCE means the client secret is optional; an id alone is enough.
    { id: 'google', name: 'Google', configured: !!googleClientId(store) },
    // Apple needs a paid team for the entitlement (and an https relay for the
    // web flow), so it stays unconfigured until that account exists.
    { id: 'apple', name: 'Apple', configured: false },
  ];
}

export function googleClientId(store: Store): string {
  return (process.env.PTYPE_GOOGLE_CLIENT_ID || store.getSetting(SETTINGS_GOOGLE_ID) || DEFAULT_GOOGLE_ID).trim();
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
    id: s.id ?? '',
    provider: s.provider,
    login: s.login,
    name: s.name,
    avatar: s.avatar,
    email: s.email,
    scope: s.scope,
    since: s.since,
    plan: planFor(),
    // No fallback to `login`: the handle screen needs to know whether this
    // account has actually claimed one.
    handle: s.handle,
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
      id: randomUUID(),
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

/** Loopback on the port the engine actually listens on. RFC 8252 prefers
 *  `127.0.0.1` over `localhost`, which some firewalls intercept. */
function redirectUri(): string {
  const base = process.env.PTYPE_PUBLIC_URL || `http://127.0.0.1:${process.env.PORT ?? 8787}`;
  return `${base.replace(/\/$/, '')}/api/auth/google/callback`;
}

/** base64url without padding, which is what both PKCE and `state` want. */
function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
  for (const [k, v] of googleStates) if (now - v.at > 600_000) googleStates.delete(k);

  // PKCE: the verifier stays here, the challenge goes to Google. A code that
  // leaks out of the browser is useless without the verifier.
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  googleStates.set(state, { at: now, verifier });

  // No `prompt=select_account`: with one Google session in the browser that
  // forces a pointless account picker. Google still asks when it must.
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: GOOGLE.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'online',
  });
  googleOutcome = { status: 'pending', at: now };
  return { url: `${GOOGLE.auth}?${params.toString()}` };
}

export async function googleCallback(
  store: Store,
  code: string,
  state: string,
): Promise<{ ok: boolean; error?: string; account?: Account }> {
  const pendingState = state ? googleStates.get(state) : undefined;
  if (!code || !state || !pendingState) {
    const error = 'That sign-in expired or was already used. Try again.';
    googleOutcome = { status: 'error', at: Date.now(), error };
    return { ok: false, error };
  }
  googleStates.delete(state);
  const id = googleClientId(store);
  if (!id) {
    const error = 'No Google client id is configured.';
    googleOutcome = { status: 'error', at: Date.now(), error };
    return { ok: false, error };
  }
  const secret = googleClientSecret(store);

  const body = new URLSearchParams({
    code,
    client_id: id,
    redirect_uri: redirectUri(),
    grant_type: 'authorization_code',
    code_verifier: pendingState.verifier,
  });
  // Desktop clients don't need a secret; send one only if it was configured,
  // so the PKCE-only path works on a stock install.
  if (secret) body.set('client_secret', secret);

  const res = await fetch(GOOGLE.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
  });
  const data = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    // Google's installed-app flow needs only PKCE. If it asks for a secret,
    // the client was created as a Web application, which always requires one.
    const raw = data.error_description || data.error || `google: ${res.status}`;
    const webClient = /client_secret is missing/i.test(raw);
    const error = webClient
      ? 'This Google client is a Web application and needs a client secret. Create a Desktop app client in the Cloud console and use its id, or paste the secret in Settings › Account › Google client.'
      : raw;
    googleOutcome = { status: 'error', at: Date.now(), error };
    return { ok: false, error };
  }

  const ures = await fetch(GOOGLE.user, { headers: { authorization: `Bearer ${data.access_token}` } });
  const u = (await ures.json()) as { email?: string; name?: string; picture?: string; sub?: string };
  const email = u.email ?? '';
  const name = u.name ?? (email.split('@')[0] || 'user');
  const handle = suggestHandle(name, email);

  const record: Stored = {
    id: randomUUID(),
    provider: 'google',
    login: handle,
    name,
    avatar: u.picture ?? '',
    email,
    scope: GOOGLE.scope,
    since: Date.now(),
    // The id_token/profile is all we need. Google's access token dies in an
    // hour and we never call Google again, so it is not written to disk.
    token: '',
    handle,
  };
  store.putSetting(SETTINGS_AUTH_GOOGLE, JSON.stringify(record));
  const acct = account(store);
  googleOutcome = { status: 'ok', at: Date.now(), account: acct };
  return { ok: true, account: acct };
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

/**
 * Ask Google what kind of client this is, without a real authorization code.
 * A bogus code gets rejected either way, but the reason says everything: a Web
 * client demands a secret before it looks at the code at all. Cheap enough to
 * run whenever someone saves a client, so nobody has to discover it mid-login.
 */
export async function googleClientKind(
  store: Store,
): Promise<{ kind: 'desktop' | 'web' | 'broken' | 'unknown'; message: string }> {
  const id = googleClientId(store);
  if (!id) return { kind: 'broken', message: 'No client id is configured.' };
  const body = new URLSearchParams({
    client_id: id,
    code: 'ptype-probe',
    grant_type: 'authorization_code',
    redirect_uri: redirectUri(),
    code_verifier: b64url(randomBytes(32)),
  });
  const secret = googleClientSecret(store);
  if (secret) body.set('client_secret', secret);
  let res: Response;
  try {
    res = await fetch(GOOGLE.token, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    });
  } catch (err) {
    return { kind: 'unknown', message: `Could not reach Google: ${(err as Error).message}` };
  }
  const data = (await res.json()) as { error?: string; error_description?: string };
  const raw = `${data.error ?? ''} ${data.error_description ?? ''}`.trim();
  if (/client_secret is missing/i.test(raw)) {
    return { kind: 'web', message: 'Web application client — needs a client secret.' };
  }
  if (/client secret is invalid/i.test(raw)) {
    return { kind: 'web', message: 'Web application client — the secret is wrong.' };
  }
  if (/invalid_client|unauthorized_client/i.test(raw)) {
    return { kind: 'broken', message: 'Google does not recognize this client id.' };
  }
  // Anything else means Google accepted the client and only objected to the
  // probe code, which is exactly what a working Desktop client does.
  return { kind: 'desktop', message: 'Desktop app client — no secret needed.' };
}

export function openUrl(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(cmd, args, () => {});
}

export function callbackPage(ok: boolean, message: string): string {
  const title = ok ? 'Signed in' : 'Sign-in failed';
  const lede = ok
    ? `${message} This tab closes itself; if it does not, close it and go back to the app.`
    : message;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} · proto Engine</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    :root { color-scheme: light dark; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; background: #f7f5ef; color: #111; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; box-sizing: border-box; }
    main { width: min(420px, 100%); }
    h1 { font-family: "Libre Baskerville", Georgia, serif; font-weight: 400; font-size: 26px; letter-spacing: -.02em; margin: 0 0 10px; }
    p { color: #555; line-height: 1.6; margin: 0; font-size: 14px; }
    button { margin-top: 22px; appearance: none; border: 0; border-radius: 9px; background: #111; color: #f7f5ef; font: inherit; font-size: 13px; padding: 10px 16px; cursor: pointer; }
    @media (prefers-color-scheme: dark) { body { background: #1b1c1f; color: #eef1f6; } p { color: #9aa4b4; } button { background: #eef1f6; color: #111; } }
  </style></head><body><main>
    <h1>${title}</h1>
    <p>${lede}</p>
    <button onclick="window.close()">Close this tab</button>
  </main>
  <script>
    // The app has the account already; this tab has said its piece.
    setTimeout(function () { window.close(); }, ${ok ? 1200 : 8000});
  </script>
  </body></html>`;
}
