import { execFile } from 'node:child_process';
import type { Store } from './store';

/**
 * Billing. Checkout runs through Stripe Payment Links (no server to host) and
 * the entitlement is a signed license key the buyer pastes into Account. The
 * engine stores the key verbatim here; verifying its signature offline is the
 * next step (entitlement enforcement) — for now we only surface that a key is
 * on file and which plan it claims.
 */
const SETTINGS_LICENSE = 'billing_license';

export interface Plan {
  id: string;
  name: string;
  price: string;
  period: string;
  pips: number;
  plugins: boolean;
  featured?: boolean;
  /** Stripe Payment Link, or '' until the seller pastes one. */
  checkout: string;
}

/** The paid tiers. Prices/tiers mirror web/lib/pricing.tsx. */
const PLANS: Omit<Plan, 'checkout'>[] = [
  { id: 'spark', name: 'Spark', price: '$5', period: 'per month', pips: 20, plugins: true, featured: true },
  { id: 'pro', name: 'Pro', price: '$20', period: 'per month', pips: 100, plugins: true },
];

/** Env wins (for CI/hosting), then a value saved in the ledger. */
function checkoutFor(store: Store, id: string): string {
  const env = (process.env[`PTYPE_STRIPE_${id.toUpperCase()}`] ?? '').trim();
  return env || (store.getSetting(`stripe_${id}`) ?? '').trim();
}

export function plans(store: Store): Plan[] {
  return PLANS.map((p) => ({ ...p, checkout: checkoutFor(store, p.id) }));
}

/** Save a plan's Stripe Payment Link (empty clears it). Only paid plans. */
export function setCheckout(store: Store, id: string, url: string): Plan[] {
  if (!PLANS.some((p) => p.id === id)) return plans(store);
  const clean = (url ?? '').trim();
  if (clean) store.putSetting(`stripe_${id}`, clean);
  else store.delSetting(`stripe_${id}`);
  return plans(store);
}

export interface LicenseSummary {
  present: boolean;
  plan?: string;
  sub?: string;
  exp?: number;
  /** Offline signature verification lands with entitlement enforcement. */
  verified: boolean;
}

export function getKey(store: Store): string | undefined {
  return store.getSetting(SETTINGS_LICENSE);
}

function decode(key: string | undefined): { plan?: string; sub?: string; exp?: number } | null {
  const m = /^PT1-([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/.exec((key ?? '').trim());
  if (!m) return null;
  try {
    return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')) as { plan?: string; sub?: string; exp?: number };
  } catch {
    return null;
  }
}

export function summary(store: Store): LicenseSummary {
  const key = getKey(store);
  if (!key) return { present: false, verified: false };
  const p = decode(key);
  return { present: true, plan: p?.plan, sub: p?.sub, exp: p?.exp, verified: false };
}

export function setKey(store: Store, key: string): LicenseSummary {
  const clean = (key ?? '').trim();
  if (clean) store.putSetting(SETTINGS_LICENSE, clean);
  else store.delSetting(SETTINGS_LICENSE);
  return summary(store);
}

export function clearKey(store: Store): LicenseSummary {
  store.delSetting(SETTINGS_LICENSE);
  return summary(store);
}

/**
 * Open a plan's Stripe Payment Link in the browser. `ref` is attached as
 * `client_reference_id` so the sale can be traced back to the signed-in account.
 */
export function openCheckout(store: Store, planId: string, ref?: string): { url?: string; error?: string } {
  const plan = plans(store).find((p) => p.id === planId);
  if (!plan) return { error: `unknown plan “${planId}”` };
  if (!plan.checkout) return { error: 'no checkout link configured yet' };
  let url = plan.checkout;
  if (ref && ref.trim()) {
    url += `${url.includes('?') ? '&' : '?'}client_reference_id=${encodeURIComponent(ref.trim())}`;
  }
  openExternal(url);
  return { url };
}

function openExternal(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(cmd, args, () => {});
}
