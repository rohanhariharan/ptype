#!/usr/bin/env node
/**
 * Issue ptype license keys. A key is a small, self-contained, offline-verifiable
 * entitlement: the seller signs a JSON payload with an Ed25519 private key, and
 * the engine verifies it with the matching public key — no server, no phone-home.
 *
 *   node scripts/license.mjs keygen
 *     → keys/license-private.pem (keep secret, gitignored)
 *     → keys/license-public.pem  (ship with the engine)
 *
 *   node scripts/license.mjs issue --plan spark|pro --email me@x.com --days 31
 *   node scripts/license.mjs inspect <key>
 *
 * Sell through Stripe (Payment Link) → Stripe emails you the sale → run `issue`
 * → the buyer pastes the key into the app's Account modal.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'keys');
const PRIVATE = join(dir, 'license-private.pem');
const PUBLIC = join(dir, 'license-public.pem');

/** Default validity (days) per plan. */
const PLANS = { spark: 31, pro: 31, team: 31, admin: 365 };

const b64u = (buf) => Buffer.from(buf).toString('base64url');

function keygen() {
  mkdirSync(dir, { recursive: true });
  if (existsSync(PRIVATE)) {
    console.error(`refusing to overwrite existing ${PRIVATE}`);
    process.exit(1);
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  writeFileSync(PRIVATE, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writeFileSync(PUBLIC, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log(`✓ wrote ${PRIVATE}\n✓ wrote ${PUBLIC}`);
  console.log('\nKeep the private key secret. Ship the public key so the engine can verify keys offline.');
}

function issue({ plan, email, days, org, seats }) {
  if (!existsSync(PRIVATE)) {
    console.error(`no private key at ${PRIVATE} — run \`node scripts/license.mjs keygen\` first`);
    process.exit(1);
  }
  if (!PLANS[plan]) {
    console.error(`--plan must be one of: ${Object.keys(PLANS).join(', ')}`);
    process.exit(1);
  }
  const now = Math.floor(Date.now() / 1000);
  const ttl = (Number(days) || PLANS[plan]) * 86400;
  const payload = { v: 1, plan, sub: email ?? '', iat: now, exp: now + ttl };
  if (org) payload.org = String(org);
  if (Number(seats) > 0) payload.seats = Number(seats);
  const body = b64u(Buffer.from(JSON.stringify(payload), 'utf8'));
  const key = createPrivateKey(readFileSync(PRIVATE));
  const sig = b64u(sign(null, Buffer.from(body), key));
  return `PT1-${body}.${sig}`;
}

function inspect(key) {
  const m = /^PT1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec((key || '').trim());
  if (!m) return { valid: false, error: 'not a PT1 key' };
  let payload;
  try {
    payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: 'unreadable payload' };
  }
  if (!existsSync(PUBLIC)) return { valid: false, payload, error: 'no public key to verify against' };
  const pub = createPublicKey(readFileSync(PUBLIC));
  const ok = verify(null, Buffer.from(m[1]), pub, Buffer.from(m[2], 'base64url'));
  const expired = typeof payload.exp === 'number' && payload.exp * 1000 < Date.now();
  return { valid: ok && !expired, expired, payload };
}

// ---- cli -----------------------------------------------------------------

function flag(args, name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const [cmd, ...args] = process.argv.slice(2);

switch (cmd) {
  case 'keygen':
    keygen();
    break;
  case 'issue': {
    const key = issue({
      plan: flag(args, 'plan'),
      email: flag(args, 'email', ''),
      days: flag(args, 'days'),
      org: flag(args, 'org'),
      seats: flag(args, 'seats'),
    });
    console.log(key);
    break;
  }
  case 'inspect': {
    const key = args.find((a) => !a.startsWith('--')) ?? '';
    const r = inspect(key);
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.valid ? 0 : 1);
  }
  default:
    console.error(
      'usage:\n' +
        '  node scripts/license.mjs keygen\n' +
        '  node scripts/license.mjs issue --plan spark|pro|team|admin --email <e> [--days N] [--org <name>] [--seats N]\n' +
        '  node scripts/license.mjs inspect <key>',
    );
    process.exit(cmd ? 1 : 0);
}
