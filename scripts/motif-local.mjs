#!/usr/bin/env node
/**
 * Tiny LAN prototype: claim motif.local over Bonjour/mDNS and serve the first
 * guest screen. This is deliberately not part of the app yet.
 *
 *   node scripts/motif-local.mjs
 *
 * Serves on port 80 so the bare http://motif.local/ URL works. Set PORT to
 * override (for example PORT=8788 when another service owns 80).
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const port = Number(process.env.PORT || 80);
const host = process.env.MOTIF_HOST || 'motif.local';
const domain = process.env.MOTIF_DOMAIN || 'local';

function lanAddress() {
  if (process.env.MOTIF_IP) return process.env.MOTIF_IP;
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

const ip = lanAddress();

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

function page(body, title = 'motif.local') {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 56px 22px; background: #f5f4f0; color: #181817;
         font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { width: min(680px, 100%); margin: 0 auto; }
  header { display: flex; align-items: baseline; gap: 10px; margin-bottom: 42px; }
  header strong { font-size: 18px; letter-spacing: -.02em; }
  header span { color: #777; font-size: 13px; }
  h1 { margin: 0 0 10px; font-size: clamp(34px, 7vw, 56px); font-weight: 500; letter-spacing: -.045em; line-height: .98; }
  h2 { margin: 0 0 8px; font-size: 15px; font-weight: 600; }
  p { margin: 0 0 14px; color: #5f5e5a; line-height: 1.55; font-size: 15px; }
  .eyebrow { margin-bottom: 12px; color: #777; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; }
  .card { margin-top: 26px; padding: 22px; border: 1px solid #d8d6ce; border-radius: 14px; background: #fff; }
  label { display: block; margin-bottom: 7px; color: #777; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; }
  .row { display: flex; gap: 8px; }
  input { flex: 1; min-width: 0; padding: 12px 13px; border: 1px solid #d8d6ce; border-radius: 9px; background: #fbfaf7; color: #181817; font: 16px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .06em; outline: none; }
  input:focus { border-color: #181817; }
  button { padding: 12px 16px; border: 0; border-radius: 9px; background: #181817; color: #fff; font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; cursor: pointer; }
  button:hover { background: #333; }
  .hint { margin-top: 11px; margin-bottom: 0; color: #888; font-size: 12px; }
  .empty { margin-top: 45px; padding-top: 22px; border-top: 1px solid #d8d6ce; }
  .empty p { margin-bottom: 0; }
  footer { margin-top: 50px; color: #888; font-size: 11px; }
  a { color: inherit; }
</style>
</head>
<body>
<main>
  <header><strong>motif</strong><span>local network</span></header>
  ${body}
  <footer>motif.local · no account required · the host can end your session at any time</footer>
</main>
</body>
</html>`;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'motif.local'}`);
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, host, ip, port }));
    return;
  }

  if (url.pathname === '/join') {
    const code = url.searchParams.get('code') || '';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(`
      <p class="eyebrow">access code</p>
      <h1>Code received.</h1>
      <p>${code ? `The code <strong>${esc(code)}</strong> was read.` : 'No code was entered.'} Guest sessions and the shared agent chat are the next wire-up.</p>
      <p><a href="/">Back</a></p>
    `, 'motif.local · join'));
    return;
  }

  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page(`
    <p class="eyebrow">shared on this network</p>
    <h1>Join a shared agent.</h1>
    <p>Ask the host for an access code. You do not need an account.</p>

    <form class="card" method="get" action="/join">
      <label for="code">Access code</label>
      <div class="row">
        <input id="code" name="code" placeholder="8-character code" autocomplete="off" autocapitalize="characters" spellcheck="false" autofocus maxlength="12">
        <button type="submit">Join</button>
      </div>
      <p class="hint">One-time code · the host approves the session · expires automatically</p>
    </form>

    <section class="empty">
      <h2>Shared here</h2>
      <p>No agents are sharing yet. Ask someone to open Motif and share one.</p>
    </section>
  `));
});

server.listen(port, '0.0.0.0', () => {
  console.log(`motif.local prototype on http://${host}:${port}/ (${ip || 'no LAN IPv4'})`);
  if (process.platform !== 'darwin') {
    console.log('mDNS registration is currently macOS-only in this prototype.');
    return;
  }
  const child = spawn('dns-sd', ['-P', 'Motif', '_http._tcp', domain, String(port), host, ip], {
    stdio: 'inherit',
  });
  child.on('error', (err) => console.error(`dns-sd failed: ${err.message}`));
  const stop = () => {
    try { child.kill('SIGINT'); } catch { /* already gone */ }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
