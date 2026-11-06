import { createPublicKey, verify } from 'node:crypto';
import { execFile } from 'node:child_process';
import type { Store } from './store';

/**
 * Licence handling.
 *
 * A licence is a small, self-contained, offline-verifiable token:
 *
 *   PT1-<base64url payload>.<base64url ed25519 signature>
 *
 * The seller signs the payload with the private key in keys/license-private.pem
 * (gitignored, never shipped). The engine verifies with the public key below —
 * no account, no phone-home, no server.
 *
 * The plan is a capability, not a different build: one binary, many keys.
 */

const SETTINGS_LICENSE = 'billing_license';

/**
 * Public by design; it ships in every build. The matching private key never
 * leaves the issuer. PTYPE_LICENSE_PUBLIC_KEY overrides it for tests and forks.
 */
const PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAz950Vr7sWU/t3qDXrgLSlmulGWFpedfeBQiuuWH8aXY=
-----END PUBLIC KEY-----`;

export interface Plan {
  id: string;
  name: string;
  price: string;
  period: string;
  pips: number;
  plugins: boolean;
  seats?: number;
  featured?: boolean;
  checkout?: string;
}

export interface License {
  present: boolean;
  verified: boolean;
  signed?: boolean;
  expired?: boolean;
  plan?: string;
  sub?: string;
  org?: string;
  seats?: number;
  exp?: number;
  daysLeft?: number;
  error?: string;
}

export const PLANS: Plan[] = [
  { id: 'spark', name: 'Spark', price: '$5', period: 'per month', pips: 20, plugins: true },
  { id: 'pro', name: 'Pro', price: '$20', period: 'per month', pips: 100, plugins: true, featured: true },
  { id: 'team', name: 'Team', price: '$15', period: 'per seat / month', pips: 100, plugins: true, seats: 3 },
];

/**
 * What each plan unlocks. Gates read this; nothing checks plan names directly.
 * Base is what you get with no key, an invalid key, or an expired one.
 */
const CAPABILITIES: Record<string, string[]> = {
  base: [],
  spark: ['hosted-models', 'priority-runs', 'early-access'],
  pro: ['duplex', 'sync', 'hosted-models', 'priority-runs', 'early-access'],
  team: [
    'duplex',
    'sync',
    'hosted-models',
    'priority-runs',
    'early-access',
    'sharing',
    'seats',
    'cost-ledger',
    'team-admin',
  ],
  // Internal: everything, no seat counting. Signed like any other key.
  admin: [
    'duplex',
    'sync',
    'hosted-models',
    'priority-runs',
    'early-access',
    'sharing',
    'seats',
    'cost-ledger',
    'team-admin',
    'admin',
  ],
};

/** How many standing workers each plan allows. The DB ceiling is higher. */
const PIP_LIMITS: Record<string, number> = { base: 5, spark: 20, pro: 100, team: 100, admin: 100 };

export function pipsLimit(plan?: string): number {
  return PIP_LIMITS[plan ?? 'base'] ?? PIP_LIMITS.base;
}

/** The plan in force right now: verified keys only, expired degrades to base. */
export function activePlan(store: Store): string {
  const l = summary(store);
  return l.verified && l.plan ? l.plan : 'base';
}

export function limits(store: Store): { plan: string; pips: number } {
  const plan = activePlan(store);
  return { plan, pips: pipsLimit(plan) };
}

export function capabilities(plan?: string): string[] {
  return CAPABILITIES[plan ?? 'base'] ?? CAPABILITIES.base;
}

export function can(plan: string | undefined, capability: string): boolean {
  return capabilities(plan).includes(capability);
}

function checkoutFor(store: Store, id: string): string {
  const env = (process.env[`PTYPE_STRIPE_${id.toUpperCase()}`] ?? '').trim();
  return env || (store.getSetting(`stripe_${id}`) ?? '').trim();
}

export function plans(store: Store): Plan[] {
  return PLANS.map((p) => ({ ...p, checkout: checkoutFor(store, p.id) }));
}

export function setCheckout(store: Store, id: string, url: string): Plan[] {
  if (!PLANS.some((p) => p.id === id)) return plans(store);
  const clean = (url ?? '').trim();
  if (clean) store.putSetting(`stripe_${id}`, clean);
  else store.delSetting(`stripe_${id}`);
  return plans(store);
}

export function getKey(store: Store): string | undefined {
  return store.getSetting(SETTINGS_LICENSE);
}

/** Decode and verify one key. Never throws on bad input. */
export function inspect(key: string, now = Date.now()): License {
  const raw = (key ?? '').trim();
  if (!raw) return { present: false, verified: false };

  const m = /^PT1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(raw);
  if (!m) return { present: true, verified: false, error: 'not a licence key' };

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return { present: true, verified: false, error: 'unreadable key' };
  }

  let signed = false;
  try {
    const pem = (process.env.PTYPE_LICENSE_PUBLIC_KEY ?? '').trim() || PUBLIC_KEY_PEM;
    signed = verify(null, Buffer.from(m[1]), createPublicKey(pem), Buffer.from(m[2], 'base64url'));
  } catch {
    signed = false;
  }

  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const expired = exp > 0 ? exp * 1000 <= now : true;
  const daysLeft = exp > 0 ? Math.max(0, Math.ceil((exp * 1000 - now) / 86_400_000)) : 0;

  return {
    present: true,
    verified: signed && !expired,
    signed,
    expired,
    plan: typeof payload.plan === 'string' ? payload.plan : undefined,
    sub: typeof payload.sub === 'string' ? payload.sub : undefined,
    org: typeof payload.org === 'string' ? payload.org : undefined,
    seats: typeof payload.seats === 'number' ? payload.seats : undefined,
    exp,
    daysLeft,
    error: signed ? (expired ? 'expired' : undefined) : 'signature does not match',
  };
}

export function summary(store: Store): License {
  return inspect(getKey(store) ?? '');
}

/**
 * Store a key only if the signature checks out. An expired key is still
 * stored: it is genuine, and the app should say "expired 3 days ago" rather
 * than pretend the person typed it wrong.
 */
export function setKey(store: Store, key: string): License {
  const clean = (key ?? '').trim();
  if (!clean) {
    store.delSetting(SETTINGS_LICENSE);
    return summary(store);
  }
  const checked = inspect(clean);
  if (!checked.signed) return checked;
  store.putSetting(SETTINGS_LICENSE, clean);
  return summary(store);
}

export function clearKey(store: Store): License {
  store.delSetting(SETTINGS_LICENSE);
  return summary(store);
}

export function checkoutUrl(store: Store, planId: string, ref?: string): { url?: string; error?: string } {
  const plan = plans(store).find((p) => p.id === planId);
  if (!plan) return { error: `unknown plan “${planId}”` };
  if (!plan.checkout) return { error: 'no checkout link configured yet' };
  let url = plan.checkout;
  if (ref && ref.trim()) {
    url += `${url.includes('?') ? '&' : '?'}client_reference_id=${encodeURIComponent(ref.trim())}`;
  }
  return { url };
}

export function openExternal(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(cmd, args, () => {
    /* best effort — the caller already has the URL */
  });
}
