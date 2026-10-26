#!/usr/bin/env node
/**
 * Tiny LAN prototype: claim motif.local over Bonjour/mDNS, join with a code,
 * then carry a simple human-to-human chat between the guest and the host.
 *
 *   MOTIF_CODE=MOM123 node scripts/motif-local.mjs
 *
 * The guest page is at http://motif.local/. The host console is local-only:
 * http://127.0.0.1/owner. The normal Motif engine stays bound to loopback.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const port = Number(process.env.PORT || 80);
const host = process.env.MOTIF_HOST || 'motif.local';
const domain = process.env.MOTIF_DOMAIN || 'local';
const owner = process.env.MOTIF_OWNER || 'Rohan';
const sessionMs = Math.max(60_000, Number(process.env.MOTIF_SESSION_MINUTES || 120) * 60_000);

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

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join('');
}

let accessCode = String(process.env.MOTIF_CODE || randomCode()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
if (accessCode.length !== 6) {
  console.error('MOTIF_CODE must be six letters/digits');
  process.exit(1);
}

const sessions = new Map();
const shared = { messages: [] };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

function page(body, title = 'motif.local', extraClass = '') {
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
  .wrap.chat { width: min(680px, 100%); max-height: calc(100vh - 56px); align-content: start; text-align: left; justify-items: stretch; padding: 28px 28px 20px; }
  .wrap.owner { width: min(900px, 100%); }
  .logo-box {
    width: 64px; height: 64px; display: grid; place-items: center;
    border: 1px solid var(--hair-2); border-radius: 18px; background: var(--glass);
    box-shadow: 0 1px 0 rgba(255,255,255,.06) inset;
  }
  .chat .logo-box { justify-self: center; width: 52px; height: 52px; border-radius: 15px; }
  .motif { display: grid; grid-template-columns: repeat(3, 7px); grid-template-rows: repeat(3, 7px); gap: 4px; }
  .chat .motif { grid-template-columns: repeat(3, 5px); grid-template-rows: repeat(3, 5px); gap: 3px; }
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
  .kicker { margin: 22px 0 14px; color: var(--faint); font-family: var(--font-mono); font-size: 9.5px; letter-spacing: .14em; text-transform: uppercase; }
  .chat .kicker { justify-self: center; margin: 16px 0 4px; }
  .qr { width: 156px; height: 156px; padding: 7px; border: 1px solid var(--hair-2); border-radius: 14px; background: #fff; image-rendering: pixelated; }
  .qr canvas { display: block; width: 100%; height: 100%; border-radius: 9px; }
  .code { display: flex; justify-content: center; gap: 6px; margin-top: 22px; }
  .code input {
    width: 43px; height: 52px; padding: 0; border: 1px solid var(--hair-2); border-radius: 10px;
    background: var(--glass); color: var(--ink); text-align: center; outline: none;
    font: 22px var(--font-mono); text-transform: uppercase;
    transition: border-color .16s ease, box-shadow .16s ease, background .16s ease;
  }
  .code input:focus { border-color: var(--r4); background: var(--glass-2); box-shadow: 0 0 0 2px rgba(166,232,255,.12); }
  .name { display: grid; gap: 6px; width: 100%; margin-top: 14px; text-align: left; }
  .name span { color: var(--faint); font-family: var(--font-mono); font-size: 9px; letter-spacing: .12em; text-transform: uppercase; }
  .name input { width: 100%; height: 38px; padding: 0 11px; border: 1px solid var(--hair-2); border-radius: 9px; background: var(--glass); color: var(--ink); font: 13px var(--font-sans); outline: none; }
  .name input:focus { border-color: var(--r4); background: var(--glass-2); }
  .join {
    margin-top: 14px; padding: 11px 22px; border: 0; border-radius: 9px;
    background: linear-gradient(180deg, #f4f7fc, #cfd6e2); color: #0a0b0e;
    cursor: pointer; font: 600 13px var(--font-sans);
    box-shadow: 0 1px 0 rgba(255,255,255,.5) inset, 0 10px 22px -12px rgba(0,0,0,.8);
  }
  .join:hover { filter: brightness(1.04); }
  .join:disabled { opacity: .5; cursor: default; }
  .hint { max-width: 286px; margin: 13px 0 0; color: var(--muted); font-size: 11.5px; line-height: 1.55; }
  .chat .hint { max-width: none; }
  .err { margin: 10px 0 0; color: var(--r1); font-size: 11.5px; }
  .foot { width: 100%; margin-top: 30px; padding-top: 14px; border-top: 1px solid var(--hair); color: var(--faint); font-family: var(--font-mono); font-size: 9px; letter-spacing: .04em; text-align: center; }
  .back { margin-top: 20px; color: var(--muted); font-size: 12px; }
  h1 { color: var(--ink); }
  a { color: inherit; }
  .chat-head { display: flex; align-items: center; gap: 12px; justify-content: space-between; }
  .chat-head h1 { margin: 0; font-size: 22px; font-weight: 500; letter-spacing: -.04em; }
  .leave { border: 0; background: none; color: var(--faint); font: 11px var(--font-mono); cursor: pointer; }
  .leave:hover { color: var(--ink); }
  .messages { display: flex; flex-direction: column; gap: 9px; width: 100%; max-height: 48vh; overflow-y: auto; margin: 18px 0 12px; padding: 2px; }
  .empty { color: var(--faint); font-size: 12.5px; text-align: center; margin: 24px 0; }
  .msg { max-width: 86%; padding: 10px 12px; border-radius: 13px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.55; }
  .msg.user { align-self: flex-end; background: linear-gradient(180deg,#f4f7fc,#cfd6e2); color: #0a0b0e; }
  .msg.agent { align-self: flex-start; border: 1px solid var(--hair); background: var(--glass); color: var(--ink); }
  .msg small { display: block; margin-top: 3px; opacity: .55; font: 9px var(--font-mono); }
  .chat-form { display: flex; gap: 8px; width: 100%; align-items: flex-end; }
  .chat-form textarea { flex: 1; min-width: 0; height: 46px; max-height: 150px; resize: none; padding: 12px 13px; border: 1px solid var(--hair-2); border-radius: 11px; background: var(--glass); color: var(--ink); font: 13.5px/1.45 var(--font-sans); outline: none; }
  .chat-form textarea:focus { border-color: var(--r4); background: var(--glass-2); }
  .chat-form button { height: 46px; padding: 0 18px; border: 0; border-radius: 11px; background: linear-gradient(180deg,#f4f7fc,#cfd6e2); color: #0a0b0e; font: 600 13px var(--font-sans); cursor: pointer; }
  .chat-form button:disabled { opacity: .45; cursor: default; }
  .share-code { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 14px; padding: 9px 11px; border: 1px solid var(--hair); border-radius: 10px; background: var(--glass); }
  .share-code span { color: var(--faint); font: 9px var(--font-mono); letter-spacing: .12em; text-transform: uppercase; }
  .share-code strong { color: var(--r3); font: 15px var(--font-mono); letter-spacing: .2em; }
  .share-code button { margin-left: auto; border: 0; background: none; color: var(--muted); font: 10px var(--font-mono); cursor: pointer; }
  .share-code button:hover { color: var(--ink); }
  .owner-grid { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 16px; width: 100%; margin-top: 18px; text-align: left; }
  .rooms { display: grid; gap: 6px; align-content: start; min-width: 0; }
  .rooms .empty { text-align: left; margin: 0; }
  .room-btn { display: grid; gap: 2px; width: 100%; padding: 9px 10px; border: 1px solid var(--hair); border-radius: 9px; background: none; color: var(--muted); text-align: left; cursor: pointer; }
  .room-btn b { color: var(--ink); font-size: 12px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .room-btn span { color: var(--faint); font: 9px var(--font-mono); }
  .room-btn:hover, .room-btn.on { background: var(--glass); border-color: var(--hair-2); color: var(--ink); }
  .owner-room { min-width: 0; }
  .owner-room .messages { max-height: 46vh; }
  .owner-tag { color: var(--r3); font: 9px var(--font-mono); letter-spacing: .08em; }
  @media (max-width: 680px) { .owner-grid { grid-template-columns: 1fr; } .rooms { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
</head>
<body>
<div class="wrap ${extraClass}">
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
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#181817';
  function inFinder(x, y) { return (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7); }
  function finder(x0, y0) {
    for (var y = 0; y < 7; y++) for (var x = 0; x < 7; x++) {
      var edge = x === 0 || y === 0 || x === 6 || y === 6;
      var core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
      if (edge || core) ctx.fillRect(pad + (x0 + x) * cell, pad + (y0 + y) * cell, cell + .2, cell + .2);
    }
  }
  for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
    if (!inFinder(x, y) && Math.random() < 0.43) ctx.fillRect(pad + x * cell, pad + y * cell, cell + .2, cell + .2);
  }
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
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
      if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; sync(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' && i > 0) { boxes[i - 1].focus(); e.preventDefault(); }
      else if (e.key === 'ArrowRight' && i < boxes.length - 1) { boxes[i + 1].focus(); e.preventDefault(); }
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
    if (hidden.value.length !== boxes.length) { e.preventDefault(); var empty = boxes.find(function (b) { return !b.value; }); if (empty) empty.focus(); }
  });
})();
(function () {
  var form = document.getElementById('chatForm');
  if (!form) return;
  var log = document.getElementById('messages');
  var input = document.getElementById('prompt');
  var send = document.getElementById('send');
  var guest = form.getAttribute('data-side') === 'guest';
  var busy = false;
  function render(messages) {
    var atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
    log.innerHTML = '';
    if (!messages.length) { var e = document.createElement('p'); e.className = 'empty'; e.textContent = 'Say hello.'; log.appendChild(e); return; }
    messages.forEach(function (m) {
      var el = document.createElement('div');
      var mine = guest ? m.from === 'guest' : m.from === 'owner';
      el.className = 'msg ' + (mine ? 'user' : 'agent');
      el.textContent = m.text;
      var meta = document.createElement('small');
      meta.textContent = (m.from === 'guest' ? m.name : '${owner.replace(/'/g, "\\'")}') + ' · ' + new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      el.appendChild(meta);
      log.appendChild(el);
    });
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  async function pull() {
    try {
      var res = await fetch('/api/chat');
      if (!res.ok) return;
      var data = await res.json();
      render(data.messages || []);
    } catch (_) {}
  }
  async function submit() {
    var text = input.value.trim();
    if (!text || busy) return;
    busy = true; input.value = ''; send.disabled = true;
    try {
      var res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: text }) });
      if (!res.ok) throw new Error((await res.text()) || ('HTTP ' + res.status));
      await pull();
    } catch (err) {
      var e = document.createElement('div'); e.className = 'msg agent'; e.textContent = 'Could not send: ' + (err && err.message ? err.message : err); log.appendChild(e);
    } finally {
      busy = false; send.disabled = false; input.focus();
    }
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); void submit(); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(); } });
  document.getElementById('leave').addEventListener('click', async function () { await fetch('/api/leave', { method: 'POST' }).catch(function () {}); location.href = '/'; });
  void pull();
  setInterval(pull, 1200);
})();
(function () {
  var roomsEl = document.getElementById('rooms');
  var log = document.getElementById('ownerMessages');
  var form = document.getElementById('ownerForm');
  if (!roomsEl || !log || !form) return;
  var input = document.getElementById('ownerPrompt');
  var send = document.getElementById('ownerSend');
  var current = null;
  function renderRooms(rooms) {
    roomsEl.innerHTML = '';
    if (!rooms.length) { var e = document.createElement('p'); e.className = 'empty'; e.textContent = 'No guests yet.'; roomsEl.appendChild(e); current = null; return; }
    if (!current || !rooms.some(function (r) { return r.id === current; })) current = rooms[0].id;
    rooms.forEach(function (r) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'room-btn' + (r.id === current ? ' on' : '');
      var name = document.createElement('b'); name.textContent = r.name || 'Guest';
      var meta = document.createElement('span'); meta.textContent = (r.active ? 'active' : 'waiting') + (r.guests && r.guests.length ? ' · ' + r.guests.join(', ') : '');
      b.appendChild(name); b.appendChild(meta);
      b.onclick = function () { current = r.id; renderRooms(rooms); void pull(); };
      roomsEl.appendChild(b);
    });
  }
  function renderMessages(messages) {
    var atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
    log.innerHTML = '';
    if (!messages.length) { var e = document.createElement('p'); e.className = 'empty'; e.textContent = 'No messages yet.'; log.appendChild(e); return; }
    messages.forEach(function (m) {
      var el = document.createElement('div'); el.className = 'msg ' + (m.from === 'owner' ? 'user' : 'agent'); el.textContent = m.text;
      var meta = document.createElement('small'); meta.textContent = (m.from === 'guest' ? m.name : 'you') + ' · ' + new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      el.appendChild(meta); log.appendChild(el);
    });
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  async function pull() {
    try {
      var r = await fetch('/api/owner/rooms');
      if (r.status === 403) { roomsEl.textContent = 'Open this page from 127.0.0.1.'; return; }
      var data = await r.json(); renderRooms(data.rooms || []);
      if (!current) { log.innerHTML = ''; return; }
      var m = await fetch('/api/owner/room?id=' + encodeURIComponent(current));
      if (m.ok) { var md = await m.json(); renderMessages(md.messages || []); }
    } catch (_) {}
  }
  async function submit() {
    var text = input.value.trim();
    if (!text || !current) return;
    send.disabled = true; input.value = '';
    try {
      await fetch('/api/owner/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: current, message: text }) });
      await pull();
    } finally { send.disabled = false; input.focus(); }
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); void submit(); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(); } });
  var codeEl = document.getElementById('shareCode');
  async function loadCode() {
    try { var r = await fetch('/api/owner/code'); if (r.ok) { var d = await r.json(); codeEl.textContent = d.code || '······'; } } catch (_) {}
  }
  document.getElementById('newCode').addEventListener('click', async function () {
    try { var r = await fetch('/api/owner/rotate', { method: 'POST' }); if (r.ok) { var d = await r.json(); codeEl.textContent = d.code; } } catch (_) {}
  });
  void loadCode(); void pull(); setInterval(pull, 1200);
})();
</script>
</body>
</html>`;
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionOf(req) {
  const token = cookies(req).motif_guest || '';
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(token); return null; }
  return s;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 100_000) req.destroy();
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function readJson(req) {
  try { return JSON.parse(await readBody(req)); } catch { return {}; }
}

function redirect(res, location, cookie) {
  const headers = { location };
  if (cookie) headers['set-cookie'] = cookie;
  res.writeHead(303, headers); res.end();
}

function isLocal(req) {
  const a = String(req.socket.remoteAddress || '');
  return a === '127.0.0.1' || a === '::1' || a.endsWith('127.0.0.1');
}

function localOnly(req, res) {
  if (isLocal(req)) return true;
  res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('the owner console is local-only: open http://127.0.0.1/owner');
  return false;
}

function pushMessage(from, name, text) {
  shared.messages.push({ from, name, text, ts: Date.now() });
  if (shared.messages.length > 200) shared.messages = shared.messages.slice(-200);
}

function append(s, from, text) {
  pushMessage(from, from === 'owner' ? owner : s.name, text);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'motif.local'}`);
  if (url.pathname.startsWith('/fonts/')) {
    const name = url.pathname.slice('/fonts/'.length);
    if (!/^[a-z0-9-]+\.woff2$/.test(name)) { res.writeHead(404); res.end('not found'); return; }
    try {
      const file = new URL(`../desktop/public/fonts/${name}`, import.meta.url);
      res.writeHead(200, { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=86400' });
      res.end(readFileSync(file));
    } catch { res.writeHead(404); res.end('not found'); }
    return;
  }

  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, host, ip, port, sessions: sessions.size }));
    return;
  }

  if (url.pathname === '/join') {
    if (req.method === 'GET') { redirect(res, '/'); return; }
    if (req.method === 'POST') {
      const body = await readBody(req);
      const code = (new URLSearchParams(body).get('code') || '').trim().toUpperCase();
      if (code !== accessCode) { console.log('guest join rejected'); return redirect(res, '/?bad=1'); }
      const name = (new URLSearchParams(body).get('name') || 'Guest').trim().slice(0, 40) || 'Guest';
      const token = randomBytes(24).toString('base64url');
      sessions.set(token, { id: randomBytes(6).toString('hex'), name, created: Date.now(), expires: Date.now() + sessionMs, messages: [] });
      console.log(`guest joined: ${name} (${sessions.size} active)`);
      return redirect(res, '/chat', `motif_guest=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(sessionMs / 1000)}`);
    }
  }

  if (url.pathname === '/chat') {
    const s = sessionOf(req);
    if (!s) return redirect(res, '/');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(`
      <div class="chat-head">
        <div>
          <p class="kicker" style="margin:0 0 5px;">chatting with ${esc(owner)}</p>
          <h1>Hello, ${esc(s.name)}.</h1>
        </div>
        <button class="leave" id="leave" type="button">Leave</button>
      </div>
      <div class="messages" id="messages"><p class="empty">Say hello.</p></div>
      <form class="chat-form" id="chatForm" data-side="guest">
        <textarea id="prompt" placeholder="Message ${esc(owner)}…" rows="1" autofocus></textarea>
        <button id="send" type="submit">Send</button>
      </form>
      <p class="hint">Human chat only · no AI, files, or tools · session ends automatically.</p>
    `, 'motif.local · chat', 'chat'));
    return;
  }

  if (url.pathname === '/api/chat') {
    const s = sessionOf(req);
    if (!s) { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'not joined' })); return; }
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ messages: shared.messages }));
      return;
    }
    if (req.method !== 'POST') { res.writeHead(405); res.end(); return; }
    const body = await readJson(req);
    const message = String(body.message || '').trim().slice(0, 4000);
    if (!message) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'message required' })); return; }
    append(s, 'guest', message);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (url.pathname === '/api/leave' && req.method === 'POST') {
    const token = cookies(req).motif_guest || '';
    sessions.delete(token);
    res.writeHead(200, { 'set-cookie': 'motif_guest=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0', 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (url.pathname === '/owner' && req.method === 'GET') {
    if (!localOnly(req, res)) return;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(`
      <div class="chat-head">
        <div>
          <p class="kicker" style="margin:0 0 5px;">host console</p>
          <h1>Guest chat.</h1>
        </div>
        <span class="owner-tag">LOCAL ONLY</span>
      </div>
      <div class="share-code"><span>access code</span><strong id="shareCode">······</strong><button id="newCode" type="button">new code</button></div>
      <div class="owner-grid">
        <aside class="rooms" id="rooms"><p class="empty">No guests yet.</p></aside>
        <section class="owner-room">
          <div class="messages" id="ownerMessages"><p class="empty">No messages yet.</p></div>
          <form class="chat-form" id="ownerForm" data-side="owner">
            <textarea id="ownerPrompt" placeholder="Message the guest…" rows="1"></textarea>
            <button id="ownerSend" type="submit">Send</button>
          </form>
        </section>
      </div>
      <p class="hint">This page only opens from 127.0.0.1. Guests cannot reach it.</p>
    `, 'motif.local · owner', 'chat owner'));
    return;
  }

  if (url.pathname.startsWith('/api/owner/')) {
    if (!localOnly(req, res)) return;
    if (url.pathname === '/api/owner/clear' && req.method === 'POST') {
      sessions.clear();
      shared.messages = [];
      console.log('owner cleared guest sessions and chat');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (url.pathname === '/api/owner/code' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ code: accessCode }));
      return;
    }
    if (url.pathname === '/api/owner/rotate' && req.method === 'POST') {
      accessCode = randomCode();
      console.log(`access code rotated: ${accessCode}`);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ code: accessCode }));
      return;
    }
    if (url.pathname === '/api/owner/rooms' && req.method === 'GET') {
      const rooms = [{
        id: 'shared',
        name: 'Shared room',
        active: sessions.size > 0,
        count: shared.messages.length,
        guests: [...sessions.values()].map((s) => s.name),
      }];
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ rooms }));
      return;
    }
    if (url.pathname === '/api/owner/room' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ name: 'Shared room', messages: shared.messages }));
      return;
    }
    if (url.pathname === '/api/owner/send' && req.method === 'POST') {
      const body = await readJson(req);
      const message = String(body.message || '').trim().slice(0, 4000);
      if (!message) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'message required' })); return; }
      pushMessage('owner', owner, message);
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'not found' }));
    return;
  }

  if (url.pathname === '/' && req.method === 'GET') {
    if (sessionOf(req)) return redirect(res, '/chat');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page(`
      <p class="kicker">shared on this network</p>
      <div class="qr"><canvas id="qr" width="210" height="210" aria-label="QR placeholder"></canvas></div>
      <form method="post" action="/join" id="joinForm">
        <input type="hidden" name="code" id="codeValue">
        <div class="code" id="codeBoxes">
          <input aria-label="Code character 1" maxlength="1" autocomplete="off" autofocus>
          <input aria-label="Code character 2" maxlength="1" autocomplete="off">
          <input aria-label="Code character 3" maxlength="1" autocomplete="off">
          <input aria-label="Code character 4" maxlength="1" autocomplete="off">
          <input aria-label="Code character 5" maxlength="1" autocomplete="off">
          <input aria-label="Code character 6" maxlength="1" autocomplete="off">
        </div>
        <label class="name"><span>Your name</span><input name="name" maxlength="40" autocomplete="given-name" placeholder="Guest" value="Guest"></label>
        <button class="join" type="submit">Join</button>
        ${url.searchParams.get('bad') ? '<p class="err">That code is not active. Ask the host for a new one.</p>' : ''}
        <p class="hint">Enter the six-character code from the host. Human chat only · the host can end the session.</p>
      </form>
    `));
    return;
  }

  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('not found');
});

server.listen(port, '0.0.0.0', () => {
  console.log(`motif.local on http://${host}:${port}/ (${ip || 'no LAN IPv4'})`);
  console.log(`access code: ${accessCode}`);
  console.log(`owner console: http://127.0.0.1/owner`);
  if (process.platform !== 'darwin') {
    console.log('mDNS registration is currently macOS-only in this prototype.');
    return;
  }
  const child = spawn('dns-sd', ['-P', 'Motif', '_http._tcp', domain, String(port), host, ip], { stdio: 'inherit' });
  child.on('error', (err) => console.error(`dns-sd failed: ${err.message}`));
  const stop = () => {
    try { child.kill('SIGINT'); } catch { /* already gone */ }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
