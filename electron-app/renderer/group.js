/*
 * A group of agents, iMessage-style: a cluster of small faces at the top of the
 * chat, an @mention in the composer that addresses one of them, and one model
 * underneath that takes the role you addressed as its instruction.
 *
 * The group is a client-side thing — the engine has no idea it exists and does
 * not need to. A message to the Researcher goes out with a system line that
 * says so, and the transcript records who it was for.
 */
(() => {
  const STORE = 'proto.group';
  const ROLES = [
    { id: 'lead', emoji: '✦', name: 'General', color: '#6b5bd2', hint: 'answers when nobody is addressed, and keeps the team honest' },
    { id: 'intern', emoji: '📝', name: 'Intern', color: '#b45309', hint: 'takes notes and keeps the thread' },
    { id: 'researcher', emoji: '🔭', name: 'Researcher', color: '#1d4ed8', hint: 'looks things up and cites them' },
    { id: 'writer', emoji: '✍️', name: 'Writer', color: '#0f766e', hint: 'drafts the prose' },
    { id: 'coder', emoji: '💻', name: 'Coder', color: '#4338ca', hint: 'writes and fixes code' },
    { id: 'critic', emoji: '🧐', name: 'Critic', color: '#be123c', hint: 'finds what is wrong with it' },
    { id: 'planner', emoji: '🗺️', name: 'Planner', color: '#047857', hint: 'breaks the work into steps' },
    { id: 'tester', emoji: '🧪', name: 'Tester', color: '#7c3aed', hint: 'runs the checks and reports' },
  ];
  const byId = Object.fromEntries(ROLES.map((r) => [r.id, r]));

  const sanitize = (ids) => {
    const list = Array.isArray(ids) ? ids.filter((id) => byId[id]) : [];
    if (!list.includes('lead')) list.unshift('lead');
    return list.length ? list : ['lead'];
  };

  const readAll = () => {
    try {
      return JSON.parse(localStorage.getItem(STORE) || '{}') || {};
    } catch {
      return {};
    }
  };

  const chatKey = () => (typeof state !== 'undefined' && state.chatId) || 'new';
  let all = readAll();
  let group = sanitize(all[chatKey()]);

  const save = () => {
    all[chatKey()] = group;
    try {
      localStorage.setItem(STORE, JSON.stringify(all));
    } catch {
      /* storage full: the group still works for this session */
    }
  };

  function loadFor(chatId) {
    all = readAll();
    group = sanitize(all[chatId || 'new']);
    loadContext(chatId);
    renderPill();
  }

  const $ = (s) => document.querySelector(s);

  /** General is the app itself, so it wears the app icon; the rest wear an
   *  emoji. One helper so the pill, the menu and the sidebar agree. */
  function face(el, role) {
    if (role.id === 'lead') {
      const img = document.createElement('img');
      img.src = 'icon.png';
      img.alt = '';
      img.draggable = false;
      el.classList.add('has-icon');
      el.appendChild(img);
    } else {
      el.textContent = role.emoji;
    }
    return el;
  }
  const members = () => group.map((id) => byId[id]).filter(Boolean);
  const groupName = () => (members().length === 1 ? members()[0].name : 'Team');

  /* ------------------------------------------------------------ the pill */

  function renderPill() {
    const cluster = $('#chat-cluster');
    const name = $('#chat-name');
    if (!cluster) return;
    cluster.textContent = '';
    const shown = members().slice(0, 3);
    const spots = [
      { x: 0, y: 0, s: 1 },
      { x: 15, y: 1, s: 0.88 },
      { x: 7, y: 15, s: 0.88 },
    ];
    shown.forEach((role, i) => {
      const spot = spots[i] || spots[2];
      const b = document.createElement('span');
      b.className = 'mini';
      b.style.background = role.color;
      b.style.left = spot.x + 'px';
      b.style.top = spot.y + 'px';
      b.style.transform = `scale(${spot.s})`;
      face(b, role);
      b.title = role.name;
      cluster.appendChild(b);
    });
    if (name) name.textContent = groupName();
  }

  /* ----------------------------------------------------------- the menu */

  let menuEl = null;

  function closeMenu() {
    menuEl?.remove();
    menuEl = null;
  }

  function openMenu(anchor) {
    closeMenu();
    const el = document.createElement('div');
    el.className = 'group-menu';
    const head = document.createElement('div');
    head.className = 'group-menu-head';
    head.textContent = 'Agents in this group';
    el.appendChild(head);

    for (const role of ROLES) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'group-row' + (group.includes(role.id) ? ' on' : '');
      const dot = document.createElement('span');
      dot.className = 'group-dot';
      dot.style.background = role.color;
      face(dot, role);
      const text = document.createElement('span');
      text.className = 'group-text';
      const nm = document.createElement('b');
      nm.textContent = role.name;
      const hint = document.createElement('em');
      hint.textContent = role.hint;
      text.append(nm, hint);
      const tick = document.createElement('span');
      tick.className = 'group-tick';
      tick.textContent = group.includes(role.id) ? '✓' : '+';
      row.append(dot, text, tick);
      row.addEventListener('click', () => {
        if (role.id === 'lead') return;
        group = group.includes(role.id) ? group.filter((id) => id !== role.id) : [...group, role.id];
        save();
        renderPill();
        openMenu(anchor);
      });
      el.appendChild(row);
    }

    const ctxRow = document.createElement('button');
    ctxRow.type = 'button';
    ctxRow.className = 'group-row ctx-row';
    ctxRow.innerHTML = '<span class="group-dot" style="background:var(--tile)">📄</span>' +
      '<span class="group-text"><b>Chat context</b><em>CHATCONTEXT.md — what every agent knows</em></span>' +
      '<span class="group-tick">…</span>';
    ctxRow.addEventListener('click', () => {
      closeMenu();
      editContext(typeof state !== 'undefined' ? state.chatId : null);
    });
    el.appendChild(ctxRow);

    const hint = document.createElement('div');
    hint.className = 'group-menu-foot';
    hint.textContent = 'Type @ in the composer to address one of them.';
    el.appendChild(hint);

    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect();
    el.style.left = Math.round(r.left + r.width / 2 - 150) + 'px';
    el.style.top = Math.round(r.bottom + 8) + 'px';
    menuEl = el;
  }

  /* -------------------------------------------------------- @mentions */

  let mentionEl = null;
  let mentionAt = null;
  let mentionPick = 0;

  function closeMention() {
    mentionEl?.remove();
    mentionEl = null;
    mentionAt = null;
  }

  function activePrompt() {
    return document.activeElement && document.activeElement.classList?.contains('prompt')
      ? document.activeElement
      : document.querySelector('#view-chat .prompt, #view-start .prompt');
  }

  function openMention(prompt, query) {
    const list = members().filter((r) => r.name.toLowerCase().startsWith(query.toLowerCase()));
    if (!list.length) return closeMention();
    if (!mentionEl) {
      mentionEl = document.createElement('div');
      mentionEl.className = 'mention-menu';
      document.body.appendChild(mentionEl);
    }
    mentionEl.textContent = '';
    mentionPick = 0;
    list.forEach((role, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'mention-row' + (i === 0 ? ' on' : '');
      const dot = document.createElement('span');
      dot.className = 'group-dot';
      dot.style.background = role.color;
      dot.textContent = role.emoji;
      const nm = document.createElement('span');
      nm.textContent = role.name;
      row.append(dot, nm);
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pickMention(role);
      });
      mentionEl.appendChild(row);
    });
    const r = prompt.getBoundingClientRect();
    mentionEl.style.left = Math.round(r.left + 10) + 'px';
    mentionEl.style.top = Math.round(r.top - mentionEl.offsetHeight - 8) + 'px';
    mentionEl.style.minWidth = Math.round(Math.min(240, r.width)) + 'px';
  }

  function pickMention(role) {
    const prompt = activePrompt();
    if (!prompt || !mentionAt) return closeMention();
    const value = prompt.value;
    const before = value.slice(0, mentionAt.start);
    let after = value.slice(prompt.selectionStart);
    // one space between the mention and whatever comes next, and the caret
    // lands after it, so typing continues as a sentence instead of a tag
    after = after.replace(/^\s+/, '');
    const insert = '@' + role.name + ' ';
    prompt.value = before + insert + after;
    const caret = before.length + insert.length;
    prompt.selectionStart = prompt.selectionEnd = caret;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    closeMention();
    prompt.focus();
  }

  function onInput(e) {
    const prompt = e.target;
    if (!prompt.classList?.contains('prompt')) return;
    const upto = prompt.value.slice(0, prompt.selectionStart);
    const m = /(?:^|\s)@([a-z]*)$/i.exec(upto);
    if (m) {
      mentionAt = { start: upto.length - m[1].length - 1 };
      openMention(prompt, m[1]);
    } else {
      closeMention();
    }
  }

  function onKey(e) {
    if (!mentionEl) return;
    const rows = [...mentionEl.querySelectorAll('.mention-row')];
    if (!rows.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mentionPick = (mentionPick + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
      rows.forEach((r, i) => r.classList.toggle('on', i === mentionPick));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      rows[mentionPick].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    } else if (e.key === 'Escape') {
      closeMention();
    }
  }

  /* ------------------------------------------------------------ the role */

  /* ------------------------------------------------------------ context */

  const CTX = 'proto.context.';
  const DEFAULT_CONTEXT =
    '# CHATCONTEXT.md\n\n' +
    'What this chat is about. Every agent reads this before answering, so put the ' +
    'facts that should survive the turn: the goal, the constraints, names, dates, ' +
    'and decisions already made.\n\n' +
    '(nothing written yet)';

  let contextText = DEFAULT_CONTEXT;

  const apiBase = () => (typeof state !== 'undefined' && state.base) || '';

  const contextFor = () => contextText || DEFAULT_CONTEXT;

  const loadContext = (chatId) => {
    if (!chatId) {
      contextText = DEFAULT_CONTEXT;
      return;
    }
    fetch(apiBase() + '/api/chats/' + encodeURIComponent(chatId) + '/context')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        contextText = String(j?.text || '').trim() || DEFAULT_CONTEXT;
      })
      .catch(() => {
        contextText = DEFAULT_CONTEXT;
      });
  };

  function editContext(chatId) {
    if (!chatId) {
      window.alert('Save this chat once (send a message) before it can keep a CHATCONTEXT.md.');
      return;
    }
    const next = window.prompt(
      'CHATCONTEXT.md — what every agent should know about this chat:',
      contextFor(),
    );
    if (next == null) return;
    contextText = next;
    fetch(apiBase() + '/api/chats/' + encodeURIComponent(chatId) + '/context', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: next }),
    }).catch(() => {
      /* the in-memory copy still carries the turn */
    });
  }

  /** Who answers this message: the @mentioned role, or General. Never null. */
  function resolve(text) {
    const m = /@([a-z]+)/i.exec(text || '');
    const named = m && members().find((r) => r.name.toLowerCase() === m[1].toLowerCase());
    const role = named || byId.lead;
    const names = members().map((r) => r.name).join(', ');
    const system = [
      `You are the ${role.name} in a small group of agents in this chat (${names}).`,
      `${role.hint.charAt(0).toUpperCase() + role.hint.slice(1)}.`,
      `Reply as ${role.name} and nobody else. You are not switching characters, and you must not narrate a conversation between agents, invent their replies, or speak for the group. If the request belongs to another role, say in one line who it belongs to and stop.`,
      `The chat's shared context follows. Treat it as background you already know; do not restate it.`,
      `--- CHATCONTEXT.md ---`,
      contextFor(),
      `--- end CHATCONTEXT.md ---`,
    ].join('\n');
    return { role, addressed: !!named, system };
  }

  /** Outline in the sender's colour. The name lives in the reply's own text —
   *  no second badge on top of the border. */
  function label(turnEl, role) {
    if (!turnEl || !role) return;
    turnEl.style.setProperty('--role', role.color);
    turnEl.classList.add('by-agent');
  }

  /* -------------------------------------------------- mention in the box */

  function tint(hex, a) {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  function paintMirror(prompt) {
    const box = prompt.closest('.prompt-box');
    const mirror = box && box.querySelector('.prompt-mirror');
    if (!mirror) return;
    const text = prompt.value;
    let html = '';
    let at = 0;
    const found = [];
    const misses = [];
    const re = /@([a-z]+)/gi;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const role = members().find((r) => r.name.toLowerCase() === m[1].toLowerCase());
      html += esc(text.slice(at, m.index));
      if (role) {
        found.push(m[0]);
        html += `<span class="mention-ghost" data-m="${esc(m[0])}" style="background:${role.color}">${esc(m[0])}</span>`;
      } else {
        html += `<span class="mention-ghost miss" data-m="${esc(m[0])}">${esc(m[0])}</span>`;
        misses.push(m[0]);
      }
      at = m.index + m[0].length;
    }
    html += esc(text.slice(at)) + '\n';
    mirror.innerHTML = html;

    // A mention that was not there a keystroke ago gets the settle animation;
    // one that was already there does not, so typing after it stays quiet.
    const before = new Set(JSON.parse(prompt.dataset.mentions || '[]'));
    for (const span of mirror.querySelectorAll('.mention-ghost')) {
      if (!before.has(span.dataset.m)) span.classList.add('pop');
    }
    prompt.dataset.mentions = JSON.stringify(found);
    mirror.scrollTop = prompt.scrollTop;

    // tell the person before they send, not after
    const hint = prompt.closest('.card')?.querySelector('.prompt-hint');
    if (hint) {
      if (misses.length) {
        hint.textContent = `${misses[0]} is not in this group — General will answer.`;
        hint.hidden = false;
      } else {
        hint.hidden = true;
      }
    }
  }

  document.addEventListener('input', (e) => {
    if (e.target.classList?.contains('prompt')) paintMirror(e.target);
  }, true);
  document.addEventListener('scroll', (e) => {
    if (e.target.classList?.contains('prompt')) paintMirror(e.target);
  }, true);

  /** The @mention inside the text becomes the role's own pill: coloured back,
   *  white text — the message shows who it was for without a second badge. */
  function stamp(turnEl, addressed) {
    if (!addressed || !turnEl) return;
    const bubble = turnEl.querySelector('.bubble');
    if (!bubble) return;
    const text = bubble.textContent;
    const m = new RegExp('@' + addressed.role.name, 'i').exec(text);
    if (!m) return;
    const chip = document.createElement('span');
    chip.className = 'mention-chip';
    chip.style.background = addressed.role.color;
    chip.textContent = m[0];
    bubble.textContent = '';
    bubble.append(
      document.createTextNode(text.slice(0, m.index)),
      chip,
      document.createTextNode(text.slice(m.index + m[0].length)),
    );
  }

  /** Small faces for a chat's team, for the topic row. */
  function clusterFor(chatId) {
    const ids = sanitize((readAll()[chatId] || ['lead']));
    const wrap = document.createElement('span');
    wrap.className = 'team';
    ids.slice(0, 3).forEach((id) => {
      const role = byId[id];
      if (!role) return;
      const b = document.createElement('span');
      b.className = 'team-dot';
      b.style.background = role.color;
      face(b, role);
      b.title = role.name;
      wrap.appendChild(b);
    });
    return wrap;
  }

  /* ------------------------------------------------------------- wiring */

  document.addEventListener('input', onInput, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', (e) => {
    if (menuEl && !menuEl.contains(e.target) && !e.target.closest('#chat-who')) closeMenu();
    if (mentionEl && !mentionEl.contains(e.target) && !e.target.classList?.contains('prompt')) closeMention();
  });

  const who = document.getElementById('chat-who');
  who?.addEventListener('click', () => (menuEl ? closeMenu() : openMenu(who)));

  window.agentGroup = { resolve, stamp, label, members, render: renderPill, loadFor, clusterFor, contextFor, editContext, paintMirror };
  renderPill();
})();
