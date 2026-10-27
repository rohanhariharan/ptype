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
const shared = { created: Date.now(), messages: [] };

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
  .motif span { display: block; border-radius: 1.5px; background: #fff; animation: logo-pulse 2.4s ease-in-out infinite; }
  @keyframes logo-pulse {
    0%, 100% { background-color: #fff; }
    50% { background-color: var(--r4); }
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

/**
 * Internal layout generator for future Action-room iterations.
 * Not exposed through the UI or API.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function circleOverlaps(candidate, placed, radius, homeRadius, gap) {
  if (Math.hypot(candidate.x, candidate.y) < radius + homeRadius + gap) return true;
  return placed.some((p) => Math.hypot(candidate.x - p.x, candidate.y - p.y) < radius * 2 + gap);
}

function respawnOutside(placed, random, ring, spacing, radius, homeRadius, gap) {
  const minRadius = Math.max(radius + homeRadius + gap, ring * spacing * 0.72);
  const maxRadius = (ring + 2) * spacing;
  for (let attempt = 0; attempt < 240; attempt++) {
    const angle = random() * Math.PI * 2;
    const distance = minRadius + random() * (maxRadius - minRadius);
    const candidate = {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
    };
    if (!circleOverlaps(candidate, placed, radius, homeRadius, gap)) return candidate;
  }
  const angle = random() * Math.PI * 2;
  return { x: Math.cos(angle) * (maxRadius + spacing), y: Math.sin(angle) * (maxRadius + spacing) };
}

function proceduralActionLayout(count, seed, spacing = 124, jitter = 16, size = 86, homeSize = 110) {
  const random = mulberry32(Number(seed) || 1);
  const out = [];
  let ring = 1;
  while (out.length < count) {
    const n = ring * 6;
    const offset = random() * Math.PI * 2;
    for (let i = 0; i < n && out.length < count; i++) {
      const angle = offset + (i / n) * Math.PI * 2 + (random() - 0.5) * 0.16;
      const radius = ring * spacing + (random() - 0.5) * jitter * 1.5;
      const candidate = {
        x: Math.cos(angle) * radius + (random() - 0.5) * jitter * 2,
        y: Math.sin(angle) * radius + (random() - 0.5) * jitter * 2,
      };
      // Every new circle checks the centre and all already placed circles.
      // If it is inside one, it respawns outside the occupied set.
      out.push(
        circleOverlaps(candidate, out, size / 2, homeSize / 2, 8)
          ? respawnOutside(out, random, ring, spacing, size / 2, homeSize / 2, 8)
          : candidate,
      );
    }
    ring++;
  }
  return out.slice(0, count);
}

function shellPage(title = 'motif.local', created = Date.now()) {
  const createdIso = new Date(created).toISOString();
  const actionLayout = proceduralActionLayout(126, Number(new Date(created)));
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
    --r4: #a6e8ff;
    --font-sans: "Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    --font-mono: "Tabular", ui-monospace, "SF Mono", Menlo, monospace;
    --font-accent: "Libre Baskerville", Georgia, serif;
  }
  @font-face { font-family: "Manrope"; src: url("/fonts/manrope-variable.woff2") format("woff2"); font-weight: 100 900; font-display: swap; }
  @font-face { font-family: "Tabular"; src: url("/fonts/tabular-400.woff2") format("woff2"); font-weight: 400; font-display: swap; }
  @font-face { font-family: "Libre Baskerville"; src: url("/fonts/libre-baskerville-400-italic.woff2") format("woff2"); font-style: italic; font-weight: 400; font-display: swap; }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--font-sans); -webkit-font-smoothing: antialiased; }
  button { font: inherit; }
  .tabbar {
    position: fixed; inset: 0 0 auto 0; z-index: 40;
    height: 56px; display: flex; align-items: center; gap: 6px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--hair);
    background: rgba(27,28,31,.92);
    backdrop-filter: blur(18px) saturate(150%);
    -webkit-backdrop-filter: blur(18px) saturate(150%);
  }
  .brand { display: inline-flex; align-items: center; gap: 7px; margin-right: 6px; color: var(--muted); font-size: 12px; font-weight: 600; letter-spacing: -.02em; }
  .brand i { width: 13px; height: 13px; display: block; border-radius: 4px; background: linear-gradient(135deg, #fff, var(--r4)); box-shadow: 0 0 10px rgba(166,232,255,.3); }
  .tabs { display: flex; align-items: center; gap: 3px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab {
    display: inline-flex; align-items: center; gap: 8px; flex: 0 0 auto;
    height: 32px; padding: 0 8px 0 11px;
    border: 1px solid transparent; border-radius: 9px;
    background: none; color: var(--muted); cursor: pointer; font-size: 12px;
  }
  .tab:hover { color: var(--ink); background: var(--glass); }
  .tab.on { color: var(--ink); background: var(--glass-2); border-color: var(--hair-2); }
  .tab-x { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 5px; color: var(--faint); font-size: 14px; line-height: 1; }
  .tab-x:hover { color: var(--ink); background: var(--glass); }
  .tab-plus { display: grid; place-items: center; width: 32px; height: 32px; flex: 0 0 auto; border: 1px solid transparent; border-radius: 9px; background: none; color: var(--faint); font-size: 19px; cursor: pointer; }
  .tab-plus:hover, .tab-plus.on { color: var(--ink); background: var(--glass); border-color: var(--hair); }
  .bar-spacer { flex: 1; }
  .bar-leave { border: 0; background: none; color: var(--faint); font: 10px var(--font-mono); cursor: pointer; padding: 7px 4px; }
  .bar-leave:hover { color: var(--ink); }
  .tabmenu {
    position: fixed; z-index: 80; top: 52px; left: 14px; width: min(330px, calc(100vw - 28px));
    padding: 8px; border: 1px solid var(--hair-2); border-radius: 16px;
    background: linear-gradient(180deg, rgba(34,36,41,.98), rgba(20,21,25,.99));
    box-shadow: 0 1px 0 rgba(255,255,255,.06) inset, 0 26px 70px -28px rgba(0,0,0,.95);
  }
  .tabmenu[hidden] { display: none; }
  .tabmenu-head { padding: 6px 8px 9px; color: var(--faint); font: 9px var(--font-mono); letter-spacing: .13em; text-transform: uppercase; }
  .tabmenu button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 8px; border: 0; border-radius: 10px; background: none; color: var(--muted); text-align: left; cursor: pointer; }
  .tabmenu button:hover { color: var(--ink); background: var(--glass-2); }
  .tabmenu .mi { display: grid; place-items: center; width: 22px; height: 22px; color: var(--faint); flex: 0 0 auto; }
  .tabmenu button:hover .mi { color: var(--ink); }
  .tabmenu b { display: block; color: var(--ink); font-size: 12px; font-weight: 500; }
  .tabmenu small { display: block; margin-top: 2px; color: var(--faint); font-size: 10px; }
  .tabview { min-height: 100vh; padding-top: 56px; }
  .start-page { min-height: calc(100vh - 56px); display: grid; place-items: center; padding: 26px; }
  .start-stack { display: grid; justify-items: center; text-align: center; gap: 16px; width: min(620px, 100%); }
  .motif-pulse { display: grid; grid-template-columns: repeat(3, 22px); grid-template-rows: repeat(3, 22px); gap: 6px; }
  .motif-pulse span { display: block; border-radius: 0; background: #fff; animation: logo-pulse 2.4s ease-in-out infinite; }
  .motif-pulse span:nth-child(2n) { animation-delay: -.24s; }
  .motif-pulse span:nth-child(3n) { animation-delay: -.48s; }
  @keyframes logo-pulse {
    0%, 100% { background-color: #fff; }
    50% { background-color: var(--r4); }
  }
  .start-new { display: inline-flex; align-items: center; gap: 7px; margin-top: 4px; padding: 7px 10px; border: 1px solid var(--hair); border-radius: 9px; background: var(--glass); color: var(--faint); font: 10px var(--font-mono); cursor: pointer; }
  .start-new:hover { color: var(--ink); border-color: var(--hair-2); background: var(--glass-2); }
  .start-stack h1 { margin: 8px 0 0; color: var(--ink); font-family: var(--font-accent); font-size: clamp(27px, 3.4vw, 38px); font-style: italic; font-weight: 400; line-height: 1.15; letter-spacing: -.02em; }
  .start-sub { max-width: 42ch; margin: 0; color: var(--faint); font-size: 12.5px; line-height: 1.6; }
  .pane { min-height: calc(100vh - 56px); padding: 30px 24px 38px; }
  .pane-inner { width: min(980px, 100%); margin: 0 auto; }
  .pane-head { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; margin-bottom: 22px; }
  .pane-head h2 { margin: 0; font-family: var(--font-accent); font-size: 30px; font-style: italic; font-weight: 400; letter-spacing: -.02em; }
  .pane-head span { color: var(--faint); font: 9px var(--font-mono); letter-spacing: .1em; text-transform: uppercase; }
  .placeholder { display: grid; justify-items: center; gap: 12px; max-width: 380px; margin: 18vh auto 0; text-align: center; }
  .placeholder-icon { display: grid; place-items: center; width: 54px; height: 54px; border: 1px solid var(--hair-2); border-radius: 16px; background: var(--glass); color: var(--faint); }
  .placeholder h3 { margin: 2px 0 0; color: var(--ink); font-size: 15px; font-weight: 500; }
  .placeholder p { margin: 0; color: var(--faint); font-size: 12px; line-height: 1.55; }
  .actions-pane { position: relative; height: calc(100vh - 56px); overflow: hidden; background: radial-gradient(ellipse at center, rgba(166,232,255,.035), transparent 58%); touch-action: none; }
  .actions-viewport { position: absolute; inset: 0; overflow: hidden; cursor: grab; touch-action: none; }
  .actions-viewport.dragging { cursor: grabbing; }
  .actions-world { position: absolute; left: 50%; top: 50%; width: 0; height: 0; will-change: transform; }
  .action-links { position: absolute; pointer-events: none; overflow: visible; }
  .action-links line { stroke: rgba(255,255,255,.11); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .action-circle {
    position: absolute; display: grid; place-items: center;
    border: 1px solid rgba(255,255,255,.12); border-radius: 50%;
    background: radial-gradient(circle at 34% 26%, rgba(255,255,255,.14), rgba(255,255,255,.055));
    color: var(--accent, var(--r4));
    box-shadow: none;
    transition: border-color .2s ease, transform .2s ease, outline-color .2s ease;
    user-select: none;
  }
  .action-circle:not(.type-home) { animation: drift-a 6.4s ease-in-out infinite; }
  .action-circle:nth-child(2n):not(.type-home) { animation-name: drift-b; animation-duration: 7.3s; animation-delay: -.9s; }
  .action-circle:nth-child(3n):not(.type-home) { animation-duration: 5.7s; animation-delay: -2.1s; }
  .action-circle:nth-child(5n):not(.type-home) { animation-duration: 8.2s; animation-delay: -1.3s; }
  .actions-viewport.moving .action-circle { animation-play-state: paused; }
  @keyframes drift-a {
    0%, 100% { translate: 0 0; }
    25% { translate: 1.6px -1.2px; }
    50% { translate: .2px 1.7px; }
    75% { translate: -1.4px -.7px; }
  }
  @keyframes drift-b {
    0%, 100% { translate: 0 0; }
    30% { translate: -1.5px 1px; }
    60% { translate: 1.2px 1.3px; }
    80% { translate: -.5px -1.5px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .action-circle { animation: none !important; }
  }
  .action-circle svg { width: 42%; height: 42%; }
  .action-circle.type-read { --accent: var(--r4); }
  .action-circle.type-write { --accent: var(--r1); }
  .action-circle.type-shell { --accent: var(--r3); }
  .action-circle.type-search { --accent: var(--r5); }
  .action-circle.type-test { --accent: var(--r3); }
  .action-circle.type-git { --accent: var(--r2); }
  .action-circle.type-globe { --accent: var(--r4); }
  .action-circle.type-memory { --accent: var(--r5); }
  .action-circle.type-home { --accent: #0a0b0e; background: #eef1f6; border-color: rgba(255,255,255,.28); color: #0a0b0e; }
  .action-circle.focused { border-color: var(--accent, #fff); outline: 2px solid var(--accent, #fff); outline-offset: 1px; box-shadow: none; transform: scale(1.04); animation: none !important; }
  .action-circle.type-home.focused { border-color: rgba(255,255,255,.35); outline-color: var(--r4); box-shadow: none; }
  .action-tip {
    position: absolute; z-index: 5; left: 50%; transform: translate(-50%, -100%);
    max-width: min(340px, calc(100vw - 40px));
    padding: 7px 10px; border-radius: 8px;
    background: #eef1f6; color: #0a0b0e;
    font: 11px/1.4 var(--font-sans); text-align: center; white-space: nowrap;
    box-shadow: 0 10px 24px -12px rgba(0,0,0,.9);
    opacity: 0; pointer-events: none; transition: opacity .18s ease;
  }
  .action-tip.on { opacity: 1; }
  .actions-hint { position: absolute; z-index: 4; left: 50%; bottom: 18px; transform: translateX(-50%); color: var(--faint); font: 9px var(--font-mono); letter-spacing: .08em; pointer-events: none; }
  .chat-pane { display: flex; flex-direction: column; width: min(760px, 100%); min-height: calc(100vh - 56px); margin: 0 auto; padding: 26px 24px 22px; }
  .chat-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .chat-head h2 { margin: 0; font-family: var(--font-accent); font-size: 27px; font-style: italic; font-weight: 400; letter-spacing: -.02em; }
  .chat-head span { color: var(--faint); font: 9px var(--font-mono); letter-spacing: .1em; text-transform: uppercase; }
  .messages { display: flex; flex-direction: column; gap: 9px; flex: 1; width: 100%; min-height: 120px; overflow-y: auto; margin: 20px 0 14px; padding: 2px; }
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
  .footline { margin-top: 12px; color: var(--faint); font: 9px var(--font-mono); letter-spacing: .04em; }
  @media (max-width: 620px) {
    .brand { display: none; }
    .pane { padding: 22px 15px 30px; }
    .chat-pane { padding: 20px 15px 16px; }
    .start-stack h1 { font-size: 27px; }
  }
</style>
</head>
<body>
<header class="tabbar">
  <span class="brand"><i></i>motif <span style="color:var(--faint);font-weight:400">local</span></span>
  <div class="tabs" id="tabs"></div>
  <button class="tab-plus" id="newTab" type="button" aria-label="New tab">+</button>
  <span class="bar-spacer"></span>
  <button class="bar-leave" id="leave" type="button">leave</button>
</header>
<nav class="tabmenu" id="tabMenu" hidden aria-label="New tab"></nav>
<main class="tabview" id="view"></main>
<script>
(function () {
  var ROOM_CREATED = ${JSON.stringify(createdIso)};
  var ACTION_LAYOUT = ${JSON.stringify(actionLayout)};
  var TABS = [
    { id: 'actions', label: 'Actions', hint: 'every action, one circle', icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="6" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="18" cy="12" r="2.2"/></svg>' },
    { id: 'messages', label: 'Messages', hint: 'TAP and normal messages', icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/></svg>' },
    { id: 'diffs', label: 'Diffs', hint: 'files touched and live cursors', icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5M9 12h6M9 16h6"/></svg>' },
    { id: 'result', label: 'Result', hint: 'live preview or code', icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>' }
  ];
  var tabs = [];
  var active = null;
  var tabsEl = document.getElementById('tabs');
  var view = document.getElementById('view');
  var menu = document.getElementById('tabMenu');
  var chatPoll = null;
  var actionsTeardown = null;

  function tabMeta(id) { return TABS.filter(function (t) { return t.id === id; })[0]; }

  function renderTabs() {
    tabsEl.innerHTML = tabs.map(function (t) {
      return '<button class="tab' + (active === t.id ? ' on' : '') + '" data-tab="' + t.id + '" type="button">' +
        '<span>' + t.label + '</span><span class="tab-x" data-close="' + t.id + '" aria-label="Close ' + t.label + '">×</span></button>';
    }).join('');
  }

  function renderMenu() {
    menu.innerHTML = '<div class="tabmenu-head">new tab</div>' + TABS.map(function (t) {
      return '<button data-tab="' + t.id + '" type="button"><span class="mi">' + t.icon + '</span><span><b>' + t.label + '</b><small>' + t.hint + '</small></span></button>';
    }).join('');
  }

  function toggleMenu(force) {
    var next = force == null ? menu.hidden : force;
    menu.hidden = !next;
    document.getElementById('newTab').classList.toggle('on', !!next);
  }

  function startHtml() {
    return '<div class="start-page"><div class="start-stack">' +
      '<div class="motif-pulse" aria-hidden="true">' + Array.from({ length: 9 }, function () { return '<span></span>'; }).join('') + '</div>' +
      '<button class="start-new" id="startNew" type="button">+ new tab</button>' +
      '<h1>Ready to see what the agents are doing?</h1>' +
      '<p class="start-sub">Open a tab to watch actions, messages, diffs, and the result.</p>' +
      '</div></div>';
  }

  function placeholder(title, copy, icon) {
    return '<div class="pane"><div class="pane-inner"><div class="pane-head"><h2>' + title + '</h2><span>waiting for activity</span></div>' +
      '<div class="placeholder"><div class="placeholder-icon">' + icon + '</div><h3>' + title + '</h3><p>' + copy + '</p></div></div></div>';
  }

  function messagesHtml() {
    return '<div class="chat-pane">' +
      '<div class="chat-head"><h2>Messages</h2><span>shared room</span></div>' +
      '<div class="messages" id="messages"><p class="empty">Say hello.</p></div>' +
      '<form class="chat-form" id="chatForm" data-side="guest"><textarea id="prompt" placeholder="Message the room…" rows="1" autofocus></textarea><button id="send" type="submit">Send</button></form>' +
      '<div class="footline">human chat · no AI yet · session ends automatically</div></div>';
  }

  function actionIcon(type) {
    var icons = {
      read: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5h6a3 3 0 0 1 3 3V21H7a3 3 0 0 0-3 3V4.5Z"/><path d="M20 4.5h-6a3 3 0 0 0-3 3V21h6a3 3 0 0 1 3 3V4.5Z"/></svg>',
      write: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
      shell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m4 7 5 5-5 5"/><path d="M12 17h8"/></svg>',
      search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
      test: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="m8 12 2.5 2.5L16 9"/></svg>',
      git: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 7v10M8 12h8"/></svg>',
      globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.3 3.8 5 3.8 8s-1.3 5.7-3.8 8c-2.5-2.3-3.8-5-3.8-8S9.5 6.3 12 4Z"/></svg>',
      memory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 4a3 3 0 0 0-3 3v1a3 3 0 0 0 0 6v1a3 3 0 0 0 3 3h1V4H9Z"/><path d="M15 4a3 3 0 0 1 3 3v1a3 3 0 0 1 0 6v1a3 3 0 0 1-3 3h-1V4h1Z"/><path d="M10 8h4M10 12h4M10 16h4"/></svg>',
      home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 11 8.5-7 8.5 7"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>'
    };
    return icons[type] || icons.search;
  }

  function actionsHtml() {
    return '<div class="actions-pane"><div class="actions-viewport" id="actionsViewport">' +
      '<div class="actions-world" id="actionsWorld"></div>' +
      '<div class="action-tip" id="actionTip"></div>' +
      '<div class="actions-hint">drag or scroll to explore</div>' +
      '</div></div>';
  }

  function buildActions() {
    var labels = {
      read: ['read src/app.tsx', 'read src/lib/api.ts', 'read package.json', 'read README.md', 'read src/styles.css', 'read server/http.ts'],
      write: ['wrote src/room.tsx', 'wrote styles/actions.css', 'wrote src/room-state.ts', 'wrote README.md', 'wrote tests/room.spec.ts', 'wrote src/tabs.ts'],
      shell: ['ran npm test', 'ran npm run build', 'ran git diff', 'ran tsc --noEmit', 'ran npm run lint', 'ran curl /health'],
      search: ['searched “session expiry”', 'searched “room events”', 'searched “cursor stream”', 'searched “TAP request”', 'searched “preview proxy”', 'searched “handle registry”'],
      test: ['verified 24 tests', 'verified room snapshot', 'verified reconnect', 'verified cursor snap', 'verified tab shell', 'verified guest join'],
      git: ['committed room layout', 'checked branch room-ui', 'committed action grid', 'reviewed diff', 'committed start page', 'checked worktree'],
      globe: ['fetched design reference', 'checked local preview', 'fetched Notion page', 'checked LAN address', 'fetched font', 'checked link'],
      memory: ['remembered room scope', 'read host decision', 'wrote session note', 'read project brief', 'remembered code scope', 'read prior room']
    };
    var types = ['read', 'write', 'shell', 'search', 'test', 'git', 'globe', 'memory'];
    var roomCreated = new Date(ROOM_CREATED).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    var actions = [{ id: 'home', type: 'home', x: 0, y: 0, size: 110, label: 'room created ' + roomCreated }];
    for (var i = 0; i < ACTION_LAYOUT.length; i++) {
      var type = types[i % types.length];
      var label = labels[type][i % labels[type].length];
      actions.push({ id: 'a' + i, type: type, x: ACTION_LAYOUT[i].x, y: ACTION_LAYOUT[i].y, size: 86, label: label });
    }
    return actions;
  }

  function initActions() {
    var viewport = document.getElementById('actionsViewport');
    var world = document.getElementById('actionsWorld');
    var tip = document.getElementById('actionTip');
    if (!viewport || !world || !tip) return;
    var actions = buildActions();
    var nodes = {};
    var extent = 0;
    actions.forEach(function (a) { extent = Math.max(extent, Math.hypot(a.x, a.y) + a.size / 2 + 24); });
    var home = actions[0];
    var links = actions.slice(1).map(function (a) {
      var d = Math.hypot(a.x, a.y);
      if (!d) return '';
      var ux = a.x / d, uy = a.y / d;
      var sx = a.x - ux * (a.size / 2 + 2), sy = a.y - uy * (a.size / 2 + 2);
      var ex = ux * (home.size / 2 + 2), ey = uy * (home.size / 2 + 2);
      return '<line x1="' + sx.toFixed(2) + '" y1="' + sy.toFixed(2) + '" x2="' + ex.toFixed(2) + '" y2="' + ey.toFixed(2) + '"/>';
    }).join('');
    world.innerHTML = '<svg class="action-links" viewBox="' + (-extent) + ' ' + (-extent) + ' ' + (extent * 2) + ' ' + (extent * 2) + '" style="left:' + (-extent) + 'px;top:' + (-extent) + 'px;width:' + (extent * 2) + 'px;height:' + (extent * 2) + 'px">' + links + '</svg>' + actions.map(function (a) {
      return '<div class="action-circle type-' + a.type + '" data-id="' + a.id + '" role="img" aria-label="' + a.label.replace(/"/g, '&quot;') + '" style="width:' + a.size + 'px;height:' + a.size + 'px;left:' + (a.x - a.size / 2) + 'px;top:' + (a.y - a.size / 2) + 'px">' + actionIcon(a.type) + '</div>';
    }).join('');
    Array.prototype.forEach.call(world.querySelectorAll('.action-circle'), function (node) { nodes[node.getAttribute('data-id')] = node; });
    var dx = 0, dy = 0, focused = null, raf = 0, timer = 0, dragging = false;
    var startX = 0, startY = 0, startDx = 0, startDy = 0;
    function apply() { world.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)'; }
    function hideTip() { tip.classList.remove('on'); }
    function showTip(a) {
      tip.textContent = a.label;
      tip.style.top = (viewport.clientHeight / 2 - a.size / 2 - 14) + 'px';
      tip.classList.add('on');
    }
    function focus(a) {
      if (focused && nodes[focused.id]) nodes[focused.id].classList.remove('focused');
      focused = a;
      if (nodes[a.id]) nodes[a.id].classList.add('focused');
    }
    function animateTo(tx, ty, done) {
      var sx = dx, sy = dy, start = performance.now();
      if (raf) cancelAnimationFrame(raf);
      function step(now) {
        var t = Math.min(1, (now - start) / 520);
        var e = 1 - Math.pow(1 - t, 5);
        dx = sx + (tx - sx) * e;
        dy = sy + (ty - sy) * e;
        apply();
        if (t < 1) raf = requestAnimationFrame(step);
        else { raf = 0; if (done) done(); }
      }
      raf = requestAnimationFrame(step);
    }
    function nearest() {
      var wx = -dx, wy = -dy;
      var best = actions[0], bestD = Infinity;
      actions.forEach(function (a) {
        var d = (a.x - wx) * (a.x - wx) + (a.y - wy) * (a.y - wy);
        if (d < bestD) { bestD = d; best = a; }
      });
      return best;
    }
    function snap() {
      hideTip();
      viewport.classList.add('moving');
      var best = nearest();
      focus(best);
      animateTo(-best.x, -best.y, function () {
        showTip(best);
        viewport.classList.remove('moving');
      });
    }
    function onWheel(e) {
      e.preventDefault();
      viewport.classList.add('moving');
      hideTip();
      dx -= e.deltaX * 1.8;
      dy -= e.deltaY * 1.8;
      apply();
      focus(nearest());
      clearTimeout(timer);
      timer = setTimeout(snap, 140);
    }
    function onDown(e) {
      if (e.button != null && e.button !== 0) return;
      dragging = true;
      viewport.classList.add('moving');
      startX = e.clientX; startY = e.clientY; startDx = dx; startDy = dy;
      hideTip();
      viewport.classList.add('dragging');
      try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
    }
    function onMove(e) {
      if (!dragging) return;
      dx = startDx + (e.clientX - startX);
      dy = startDy + (e.clientY - startY);
      apply();
      focus(nearest());
    }
    function onUp(e) {
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
      snap();
    }
    function onResize() {
      if (!focused) return;
      dx = -focused.x; dy = -focused.y; apply(); showTip(focused);
    }
    Array.prototype.forEach.call(world.querySelectorAll('.action-circle'), function (node) {
      node.addEventListener('click', function () {
        var a = actions.filter(function (x) { return x.id === node.getAttribute('data-id'); })[0];
        if (!a) return;
        hideTip(); viewport.classList.add('moving'); focus(a); animateTo(-a.x, -a.y, function () { showTip(a); viewport.classList.remove('moving'); });
      });
    });
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('pointerdown', onDown);
    viewport.addEventListener('pointermove', onMove);
    viewport.addEventListener('pointerup', onUp);
    viewport.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', onResize);
    apply();
    focus(actions[0]);
    showTip(actions[0]);
    actionsTeardown = function () {
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('pointerdown', onDown);
      viewport.removeEventListener('pointermove', onMove);
      viewport.removeEventListener('pointerup', onUp);
      viewport.removeEventListener('pointercancel', onUp);
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }

  function render() {
    if (actionsTeardown) { actionsTeardown(); actionsTeardown = null; }
    renderTabs();
    if (!active) {
      view.innerHTML = startHtml();
      return;
    }
    var meta = tabMeta(active);
    if (active === 'messages') view.innerHTML = messagesHtml();
    else if (active === 'actions') view.innerHTML = actionsHtml();
    else if (active === 'diffs') view.innerHTML = placeholder('Diffs', 'Files touched by the agents will appear here, with live cursors while they edit.', TABS[2].icon);
    else view.innerHTML = placeholder(meta.label, 'The live preview or code result will appear here.', meta.icon);
    if (active === 'messages') initChat();
    if (active === 'actions') initActions();
  }

  function openTab(id) {
    if (!tabs.some(function (t) { return t.id === id; })) tabs.push(tabMeta(id));
    active = id;
    toggleMenu(false);
    render();
    if (id === 'messages') loadChat();
  }

  function closeTab(id) {
    var i = tabs.findIndex(function (t) { return t.id === id; });
    if (i < 0) return;
    tabs.splice(i, 1);
    if (active === id) active = tabs.length ? tabs[Math.max(0, i - 1)].id : null;
    render();
  }

  function emptyChat(log) {
    var e = document.querySelector('.messages .empty');
    if (e) e.remove();
  }

  function renderChat(messages) {
    var log = document.getElementById('messages');
    if (!log) return;
    var atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
    log.innerHTML = '';
    if (!messages.length) { var e = document.createElement('p'); e.className = 'empty'; e.textContent = 'Say hello.'; log.appendChild(e); return; }
    messages.forEach(function (m) {
      var el = document.createElement('div');
      el.className = 'msg ' + (m.from === 'guest' ? 'user' : 'agent');
      el.textContent = m.text;
      var meta = document.createElement('small');
      meta.textContent = (m.from === 'guest' ? m.name : 'host') + ' · ' + new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      el.appendChild(meta);
      log.appendChild(el);
    });
    if (atBottom) log.scrollTop = log.scrollHeight;
  }

  async function loadChat() {
    if (active !== 'messages') return;
    try {
      var r = await fetch('/api/chat');
      if (!r.ok) return;
      var d = await r.json();
      renderChat(d.messages || []);
    } catch (_) {}
  }

  function initChat() {
    var form = document.getElementById('chatForm');
    if (!form) return;
    var input = document.getElementById('prompt');
    var send = document.getElementById('send');
    var busy = false;
    async function submit() {
      var text = input.value.trim();
      if (!text || busy) return;
      busy = true; input.value = ''; send.disabled = true;
      try {
        var r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: text }) });
        if (!r.ok) throw new Error((await r.text()) || ('HTTP ' + r.status));
        await loadChat();
      } catch (err) {
        var log = document.getElementById('messages');
        if (log) { var e = document.createElement('div'); e.className = 'msg agent'; e.textContent = 'Could not send: ' + (err && err.message ? err.message : err); log.appendChild(e); }
      } finally { busy = false; send.disabled = false; input.focus(); }
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); void submit(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(); } });
    void loadChat();
  }

  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-tab]');
    if (tab) { openTab(tab.getAttribute('data-tab')); return; }
    var close = e.target.closest('[data-close]');
    if (close) { e.stopPropagation(); closeTab(close.getAttribute('data-close')); return; }
    if (e.target.closest('#newTab') || e.target.closest('#startNew')) { toggleMenu(); return; }
    if (!e.target.closest('#tabMenu') && !e.target.closest('#newTab')) toggleMenu(false);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggleMenu(false); });
  document.getElementById('leave').addEventListener('click', async function () { await fetch('/api/leave', { method: 'POST' }).catch(function () {}); location.href = '/'; });

  renderMenu();
  render();
  chatPoll = setInterval(loadChat, 1200);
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
    res.end(shellPage('motif.local · room', shared.created));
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
      shared.created = Date.now();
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
