/**
 * A context menu for the selection. The actions are placeholders for now —
 * they log and close; nothing is wired to a model yet.
 */

import mermaid from "mermaid";

const api = window.reader;

const dirName = (p) => p.replace(/[\\/][^\\/]*$/, "");

const ACTIONS = {
  diagram: {
    system: `You draw Mermaid flowcharts. Reply with Mermaid source only — no prose, no backticks.

Follow this shape exactly, replacing the content but keeping the structure, the shape variety and the classes:

flowchart LR
  A(Start) --> B[Gather]
  B --> C{Ready?}
  C -->|yes| D[(Record)]
  C -->|no| E>Another pass]
  E --> B
  D ==> F[[Publish]]
  F -.-> G(Watch replies)
  classDef accent fill:FILL1,stroke:STROKE1,color:TEXT1
  classDef warn fill:FILL2,stroke:STROKE2,color:TEXT1
  classDef data fill:FILL3,stroke:STROKE3,color:TEXT1
  classDef calm fill:FILL4,stroke:STROKE4,color:TEXT1
  class A,F accent
  class C,E warn
  class D data
  class B,G calm

Rules:
- 6 to 12 nodes, laid out left to right.
- Keep all four classDef lines and use every class at least once.
- Mix -->, -.-> and ==>; label a branch when it clarifies the decision.
- No legend, no colour key, no swatch nodes.
- Short labels: no more than six words.`,
    prompt: (text) => `Diagram this passage. Output Mermaid only, following the required shape.\n\nPassage:\n${text}`,
  },
  explain: {
    system: "You explain a passage in plain language. Two to four sentences. No preamble, no restating the passage.",
    prompt: (text) => `Explain this passage:\n\n${text}`,
  },
  summarise: {
    system: "You summarise. At most three short bullets. No preamble.",
    prompt: (text) => `Summarise this:\n\n${text}`,
  },
  rewrite: {
    system: "You rewrite a passage more clearly while keeping its meaning. Reply with the rewrite only.",
    prompt: (text) => `Rewrite this:\n\n${text}`,
  },
  translate: {
    system:
      "You translate. If the passage is not English, translate it into English; otherwise translate it into Spanish. Reply with the translation only.",
    prompt: (text) => `Translate this:\n\n${text}`,
  },
};

const ITEMS = [
  {
    id: "diagram",
    label: "Create Diagram",
    icon: `<rect x="1.7" y="1.9" width="5" height="4" rx="1"/><rect x="1.7" y="10.1" width="5" height="4" rx="1"/><rect x="9.3" y="6" width="5" height="4" rx="1"/><path d="M6.7 3.9h1.4v4.1h1.2M6.7 12.1h1.4V8"/>`,
  },
  {
    id: "explain",
    label: "Explain",
    icon: `<path d="M8 2.1a4.2 4.2 0 0 0-2.5 7.6c.4.3.6.8.6 1.3h3.8c0-.5.2-1 .6-1.3A4.2 4.2 0 0 0 8 2.1Z"/><path d="M6.4 13.1h3.2M7 14.6h2"/>`,
  },
  {
    id: "summarise",
    label: "Summarise",
    icon: `<path d="M2.4 3.9h11.2M2.4 7h11.2M2.4 10.1h7.4M2.4 13.2h4.6"/>`,
  },
  {
    id: "rewrite",
    label: "Rewrite",
    icon: `<path d="M11.1 2.5 13.5 4.9 6 12.4l-3.4 1.1 1-3.5 7.5-7.5Z"/><path d="M9.7 3.9l2.4 2.4"/>`,
  },
  {
    id: "translate",
    label: "Translate",
    icon: `<circle cx="8" cy="8" r="5.9"/><path d="M2.3 8h11.4"/><path d="M8 2.1a9.4 9.4 0 0 1 0 11.8 9.4 9.4 0 0 1 0-11.8Z"/>`,
  },
];

export function mountContextMenu(view, options = {}) {
  const getPath = options.getPath ?? (() => null);
  const persist = options.save ?? (() => {});
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.hidden = true;
  menu.setAttribute("role", "menu");

  for (const item of ITEMS) {
    const btn = document.createElement("button");
    btn.className = "menu-item";
    btn.type = "button";
    btn.setAttribute("role", "menuitem");
    btn.dataset.id = item.id;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "15");
    svg.setAttribute("height", "15");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.4");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = item.icon;

    const label = document.createElement("span");
    label.textContent = item.label;

    btn.append(svg, label);
    menu.appendChild(btn);
  }

  document.body.appendChild(menu);

  let open = false;

  const close = () => {
    if (!open) return;
    menu.hidden = true;
    open = false;
  };

  const show = (x, y) => {
    menu.hidden = false;
    open = true;

    const { width, height } = menu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - width - 8);
    const top = Math.max(8, Math.min(y, window.innerHeight - height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    menu.querySelector(".menu-item")?.focus({ preventScroll: true });
  };

  view.dom.addEventListener("contextmenu", (event) => {
    const selection = view.state.selection.main;
    if (selection.empty) return;
    event.preventDefault();
    show(event.clientX, event.clientY);
  });

  const answer = document.createElement("aside");
  answer.className = "answer";
  answer.hidden = true;
  document.body.appendChild(answer);

  const hideAnswer = () => {
    answer.hidden = true;
  };

  const ask = async (id, x, y) => {
    const sel = view.state.selection.main;
    const text = view.state.sliceDoc(sel.from, sel.to).trim();
    if (!text) return;

    const action = ACTIONS[id];
    const model = localStorage.getItem("reader.model") || "llama3.2:3b";

    answer.hidden = false;
    answer.style.left = `${Math.min(x, window.innerWidth - 400)}px`;
    answer.style.top = `${Math.min(y, window.innerHeight - 220)}px`;
    answer.innerHTML = "";

    const head = document.createElement("header");
    head.className = "answer-head";
    const title = document.createElement("span");
    title.className = "answer-title";
    title.textContent = ITEMS.find((i) => i.id === id)?.label || id;
    const meta = document.createElement("span");
    meta.className = "answer-meta";
    meta.textContent = model;
    head.append(title, meta);

    const body = document.createElement("div");
    body.className = "answer-body thinking";
    body.textContent = "Thinking…";

    answer.append(head, body);

    const result = await api.ai({ system: action.system, prompt: action.prompt(text), model });

    body.classList.remove("thinking");
    if (result?.ok) {
      body.textContent = result.text || "(nothing came back)";
      meta.textContent = `${result.model} · ${(result.ms / 1000).toFixed(1)}s`;
    } else {
      body.textContent = `Ollama didn't answer (${result?.error || "unknown error"}). Start it with \`ollama serve\` and pull a model.`;
      meta.textContent = "no model";
    }
  };

  const note = (x, y, title, text, meta = "") => {
    answer.hidden = false;
    answer.style.left = `${Math.min(x, window.innerWidth - 400)}px`;
    answer.style.top = `${Math.min(y, window.innerHeight - 220)}px`;
    answer.innerHTML = "";

    const head = document.createElement("header");
    head.className = "answer-head";
    const t = document.createElement("span");
    t.className = "answer-title";
    t.textContent = title;
    const m = document.createElement("span");
    m.className = "answer-meta";
    m.textContent = meta;
    head.append(t, m);

    const body = document.createElement("div");
    body.className = "answer-body";
    body.textContent = text;

    answer.append(head, body);
  };

  const paragraphEnd = (from) => {
    const doc = view.state.doc;
    let line = doc.lineAt(from);
    while (line.number < doc.lines) {
      const next = doc.line(line.number + 1);
      if (!next.text.trim()) break;
      if (/^(#{1,6}\s|```|\||>\s|[-*+]\s|\d+[.)]\s|!\[)/.test(next.text)) break;
      line = next;
    }
    return line.to;
  };

  const makeDiagram = async (x, y, text) => {
    const file = getPath();
    if (!file) {
      note(x, y, "Create Diagram", "Save the document first — the diagram is written into a diagrams/ folder beside it.");
      return;
    }

    const token = `![Diagram](pending-${Date.now()})`;
    const at = paragraphEnd(view.state.selection.main.to);
    view.dispatch({
      changes: { from: at, insert: `\n\n${token}\n` },
      selection: { anchor: at + token.length + 3 },
    });
    view.focus();

    const model = localStorage.getItem("reader.model") || "llama3.2:3b";
    const result = await api.ai({
      system: ACTIONS.diagram.system,
      prompt: ACTIONS.diagram.prompt(text),
      model,
    });

    const swap = (replacement) => {
      const index = view.state.doc.toString().indexOf(token);
      if (index < 0) return;
      view.dispatch({
        changes: { from: index, to: index + token.length, insert: replacement },
      });
    };

    if (!result?.ok) {
      swap("");
      persist();
      note(x, y, "Create Diagram", `Ollama didn't answer (${result?.error || "unknown error"}). Start it with \`ollama serve\` and pull a model.`, "no model");
      return;
    }

    const dark = document.documentElement.dataset.theme === "dark";
    const palette = dark
      ? {
          fill1: "#26304a", stroke1: "#6f8fc9", fill2: "#3a3320", stroke2: "#c2a15a",
          fill3: "#2f2438", stroke3: "#a389c9", fill4: "#1f3630", stroke4: "#6fae99",
          text: "#e9e6df", line: "#8b93a3",
        }
      : {
          fill1: "#e6edfa", stroke1: "#5b7bb3", fill2: "#f8f0d9", stroke2: "#b08c3f",
          fill3: "#f1e8f9", stroke3: "#8a6fb0", fill4: "#e4f2ec", stroke4: "#4f8f7c",
          text: "#1b1b19", line: "#6f6b62",
        };

    const source = result.text
      .replace(/^\s*```[a-z]*\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim()
      .replace(/\bFILL1\b/g, palette.fill1)
      .replace(/\bSTROKE1\b/g, palette.stroke1)
      .replace(/\bFILL2\b/g, palette.fill2)
      .replace(/\bSTROKE2\b/g, palette.stroke2)
      .replace(/\bFILL3\b/g, palette.fill3)
      .replace(/\bSTROKE3\b/g, palette.stroke3)
      .replace(/\bFILL4\b/g, palette.fill4)
      .replace(/\bSTROKE4\b/g, palette.stroke4)
      .replace(/\bTEXT1\b/g, palette.text);

    if (!/^\s*(graph|flowchart)\s/im.test(source)) {
      swap("");
      persist();
      note(x, y, "Create Diagram", "The model answered in prose instead of a diagram. Try again, or select a shorter passage.");
      return;
    }

    let svg = "";
    try {
      mermaid.initialize({
        startOnLoad: false,
        suppressErrorRendering: true,
        securityLevel: "strict",
        theme: "base",
        fontFamily: '"Inter", -apple-system, system-ui, sans-serif',
        themeVariables: {
          background: "transparent",
          primaryColor: palette.fill1,
          primaryTextColor: palette.text,
          primaryBorderColor: palette.stroke1,
          lineColor: palette.line,
          secondaryColor: palette.fill3,
          tertiaryColor: palette.fill4,
          fontSize: "14px",
        },
        flowchart: { curve: "basis", htmlLabels: true, useMaxWidth: true, nodeSpacing: 44, rankSpacing: 64, padding: 12 },
      });
      svg = (await mermaid.render(`d${Date.now()}`, source)).svg;
    } catch {
      swap("");
      persist();
      note(x, y, "Create Diagram", "The model replied, but not with a diagram the renderer could read. Try again, or ask for something more concrete.");
      return;
    }

    try {
      const rel = await api.asset({
        base: dirName(file),
        name: text.split(/\s+/).slice(0, 5).join(" ").slice(0, 40) || "diagram",
        data: svg,
      });
      swap(`![Diagram](${rel})`);
      persist();
    } catch (err) {
      swap("");
      persist();
      note(x, y, "Create Diagram", String(err?.message || err));
    }
  };

  menu.addEventListener("click", (event) => {
    const item = event.target.closest(".menu-item");
    if (!item) return;
    const { left, top } = menu.getBoundingClientRect();
    const id = item.dataset.id;
    close();

    if (id === "diagram") {
      const sel = view.state.selection.main;
      const text = view.state.sliceDoc(sel.from, sel.to).trim();
      if (text) makeDiagram(left + 12, top + 12, text);
      return;
    }

    ask(id, left + 12, top + 12);
    view.focus();
  });

  menu.addEventListener("keydown", (event) => {
    const items = [...menu.querySelectorAll(".menu-item")];
    const index = items.indexOf(document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length].focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      items[index]?.click();
    }
  });

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!answer.hidden && !answer.contains(event.target)) hideAnswer();
    },
    true,
  );

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!open) return;
      if (!menu.contains(event.target)) close();
    },
    true,
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !answer.hidden) hideAnswer();
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
      view.focus();
    }
  });

  view.scrollDOM.addEventListener("scroll", close, { passive: true });
  window.addEventListener("blur", close);
}
