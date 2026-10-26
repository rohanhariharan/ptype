#!/usr/bin/env node
/**
 * Tiny LAN prototype: claim motif.local over Bonjour/mDNS and serve the guest
 * entry screen. This is deliberately not part of the app yet.
 *
 *   node scripts/motif-local.mjs
 *
 * Serves on port 80 so the bare http://motif.local/ URL works. Set PORT to
 * override (for example PORT=8788 when another service owns 80).
 */
import { readFileSync } from 'node:fs';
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
    :root {
      color-scheme: dark;
      --bg: #1b1c1f;
      --bg-2: #222429;
      --ink: #eef1f6;
      --muted: #9aa4b4;
      --faint: #616b7c;
      --hair: rgba(255,255,255,.08);
      --hair-2: rgba(255,255,255,.14);
      --glass: rgba(255,255,255,.045);
      --glass-2: rgba(255,255,255,.07);
      --r1: #ffb59e;
      --r2: #ffe2a0;
      --r3: #b7f0c8;
      --r4: #a6e8ff;
      --r5: #c3b8ff;
      --font-sans: "Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      --font-mono: "Tabular", ui-monospace, "SF Mono", Menlo, monospace;
    }
    @font-face { font-family: "Manrope"; src: url("/fonts/manrope-variable.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }
    @font-face { font-family: "Tabular"; src: url("/fonts/tabular-400.woff2") format("woff2"); font-weight: 400; font-display: swap; }
    * { box-sizing: border-box; }
    body {
      min-height: 100vh; margin: 0; padding: 28px;
      display: grid; place-items: center;
      background: var(--bg); color: var(--ink);
      font-family: var(--font-sans);
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      width: min(392px, 100%);
      padding: 34px 30px 20px;
      display: grid; justify-items: center; text-align: center;
      border: 1px solid var(--hair-2);
      border-radius: 24px;
      background: linear-gradient(180deg, rgba(34,36,41,.96), rgba(20,21,25,.98));
      box-shadow: 0 1px 0 rgba(255,255,255,.06) inset, 0 34px 80px -40px rgba(0,0,0,.95);
    }
    .logo-box {
      width: 64px; height: 64px; display: grid; place-items: center;
      border: 1px solid var(--hair-2); border-radius: 18px; background: var(--glass);
      box-shadow: 0 1px 0 rgba(255,255,255,.06) inset;
    }
    .motif { display: grid; grid-template-columns: repeat(3, 7px); grid-template-rows: repeat(3, 7px); gap: 4px; }
    .motif span { display: block; border-radius: 1.5px; animation: pulse 2.6s ease-in-out infinite; }
    .motif span:nth-child(1) { background: var(--r1); animation-delay: 0s; }
    .motif span:nth-child(2) { background: var(--r2); animation-delay: .12s; }
    .motif span:nth-child(3) { background: var(--r3); animation-delay: .24s; }
    .motif span:nth-child(4) { background: var(--r4); animation-delay: .36s; }
    .motif span:nth-child(5) { background: var(--r5); animation-delay: .48s; }
    .motif span:nth-child(6) { background: var(--r1); animation-delay: .6s; }
    .motif span:nth-child(7) { background: var(--r2); animation-delay: .72s; }
    .motif span:nth-child(8) { background: var(--r3); animation-delay: .84s; }
    .motif span:nth-child(9) { background: var(--r4); animation-delay: .96s; }
    @keyframes pulse {
      0%, 100% { transform: scale(.55); opacity: .28; }
      45% { transform: scale(1); opacity: 1; }
    }
    .kicker {
      margin: 22px 0 14px; color: var(--faint);
      font-family: var(--font-mono); font-size: 9.5px;
      letter-spacing: .14em; text-transform: uppercase;
    }
    .qr {
      width: 156px; height: 156px; padding: 7px;
      border: 1px solid var(--hair-2); border-radius: 14px; background: #fff;
      image-rendering: pixelated;
    }
    .qr canvas { display: block; width: 100%; height: 100%; border-radius: 9px; }
    .code { display: flex; justify-content: center; gap: 6px; margin-top: 22px; }
    .code input {
      width: 43px; height: 52px; padding: 0;
      border: 1px solid var(--hair-2); border-radius: 10px;
      background: var(--glass); color: var(--ink); text-align: center; outline: none;
      font: 22px var(--font-mono); text-transform: uppercase;
      transition: border-color .16s ease, box-shadow .16s ease, background .16s ease;
    }
    .code input:focus { border-color: var(--r4); background: var(--glass-2); box-shadow: 0 0 0 2px rgba(166,232,255,.12); }
    .join {
      margin-top: 14px; padding: 11px 22px; border: 0; border-radius: 9px;
      background: linear-gradient(180deg, #f4f7fc, #cfd6e2); color: #0a0b0e;
      cursor: pointer; font: 600 13px var(--font-sans);
      box-shadow: 0 1px 0 rgba(255,255,255,.5) inset, 0 10px 22px -12px rgba(0,0,0,.8);
    }
    .join:hover { filter: brightness(1.04); }
    .hint { max-width: 286px; margin: 13px 0 0; color: var(--muted); font-size: 11.5px; line-height: 1.55; }
    .foot {
      width: 100%; margin-top: 30px; padding-top: 14px;
      border-top: 1px solid var(--hair);
      color: var(--faint); font-family: var(--font-mono);
      font-size: 9px; letter-spacing: .04em;
    }
    .back { margin-top: 20px; color: var(--muted); font-size: 12px; }
    h1 { color: var(--ink); }
    a { color: inherit; }
  </style>
</head>
<body>
<div class="wrap">
  <div class="logo-box" aria-label="Motif">
    <div class="motif" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
  </div>
  ${body}
  <div class="foot">motif.local · local network</div>
</div>
<script>
(function () {
  var canvas = document.getElementById('qr');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var n = 21, pad = 9, cell = (canvas.width - pad * 2) / n;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#181817';
  function inFinder(x, y) {
    return (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  }
  function finder(x0, y0) {
    for (var y = 0; y < 7; y++) {
      for (var x = 0; x < 7; x++) {
        var edge = x === 0 || y === 0 || x === 6 || y === 6;
        var core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        if (edge || core) ctx.fillRect(pad + (x0 + x) * cell, pad + (y0 + y) * cell, cell + .2, cell + .2);
      }
    }
  }
  for (var y = 0; y < n; y++) {
    for (var x = 0; x < n; x++) {
      if (inFinder(x, y)) continue;
      if (Math.random() < 0.43) ctx.fillRect(pad + x * cell, pad + y * cell, cell + .2, cell + .2);
    }
  }
  finder(0, 0);
  finder(n - 7, 0);
  finder(0, n - 7);
})();
(function () {
  var boxes = Array.prototype.slice.call(document.querySelectorAll('#codeBoxes input'));
  var hidden = document.getElementById('codeValue');
  var form = document.getElementById('joinForm');
  if (!boxes.length || !hidden || !form) return;
  function sync() { hidden.value = boxes.map(function (b) { return b.value; }).join(''); }
  boxes.forEach(function (box, i) {
    box.addEventListener('input', function () {
      box.value = box.value.replace(/[^a-z0-9]/gi, '').slice(-1).toUpperCase();
      if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
      sync();
    });
    box.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace' && !box.value && i > 0) {
        boxes[i - 1].focus();
        boxes[i - 1].value = '';
        sync();
        e.preventDefault();
      } else if (e.key === 'ArrowLeft' && i > 0) {
        boxes[i - 1].focus();
        e.preventDefault();
      } else if (e.key === 'ArrowRight' && i < boxes.length - 1) {
        boxes[i + 1].focus();
        e.preventDefault();
      }
    });
    box.addEventListener('paste', function (e) {
      e.preventDefault();
      var text = (e.clipboardData || window.clipboardData).getData('text').replace(/[^a-z0-9]/gi, '').slice(0, boxes.length);
      boxes.forEach(function (b, j) { b.value = (text[j] || '').toUpperCase(); });
      sync();
      boxes[Math.min(text.length, boxes.length - 1)].focus();
    });
  });
  form.addEventListener('submit', function (e) {
    sync();
    if (hidden.value.length !== boxes.length) {
      e.preventDefault();
      var empty = boxes.find(function (b) { return !b.value; });
      if (empty) empty.focus();
    }
  });
})();
</script>
</body>
</html>`;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'motif.local'}`);
  if (url.pathname.startsWith('/fonts/')) {
    const name = url.pathname.slice('/fonts/'.length);
    if (!/^[a-z0-9-]+\.woff2$/.test(name)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    try {
      const file = new URL(`../desktop/public/fonts/${name}`, import.meta.url);
      const bytes = readFileSync(file);
      res.writeHead(200, { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=86400' });
      res.end(bytes);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
    return;
  }
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, host, ip, port }));
    return;
  }

  if (url.pathname === '/join') {
    const code = (url.searchParams.get('code') || '').trim().toUpperCase();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(`
      <p class="kicker">access code</p>
      <h1 style="margin:0;font-size:30px;font-weight:500;letter-spacing:-.04em;">Code received.</h1>
      <p class="hint" style="margin-top:10px;">${code ? `The code <strong>${esc(code)}</strong> was read.` : 'No code was entered.'} Guest sessions and the shared agent chat are the next wire-up.</p>
      <p class="back"><a href="/">Back</a></p>
    `, 'motif.local · join'));
    return;
  }

  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page(`
    <p class="kicker">shared on this network</p>
    <div class="qr"><canvas id="qr" width="210" height="210" aria-label="QR placeholder"></canvas></div>
    <form method="get" action="/join" id="joinForm">
      <input type="hidden" name="code" id="codeValue">
      <div class="code" id="codeBoxes">
        <input aria-label="Code character 1" maxlength="1" inputmode="text" autocomplete="off" autofocus>
        <input aria-label="Code character 2" maxlength="1" inputmode="text" autocomplete="off">
        <input aria-label="Code character 3" maxlength="1" inputmode="text" autocomplete="off">
        <input aria-label="Code character 4" maxlength="1" inputmode="text" autocomplete="off">
        <input aria-label="Code character 5" maxlength="1" inputmode="text" autocomplete="off">
        <input aria-label="Code character 6" maxlength="1" inputmode="text" autocomplete="off">
      </div>
      <button class="join" type="submit">Join</button>
      <p class="hint">Enter the six-character code from the host. One-time use · the host can end the session.</p>
    </form>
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
