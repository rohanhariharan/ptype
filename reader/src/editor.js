import { EditorView, ViewPlugin, Decoration, WidgetType, keymap, drawSelection, highlightSpecialChars } from "@codemirror/view";
import { EditorState, Compartment, StateField } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/**
 * Live preview: one pane, markdown rendered as you type. Syntax is hidden
 * everywhere except the line the cursor is on, the way Obsidian behaves.
 */

class Bullet extends WidgetType {
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-bullet";
    s.textContent = "•";
    return s;
  }
}

class Table extends WidgetType {
  constructor(rows) {
    super();
    this.rows = rows;
  }
  eq(other) {
    return other.rows.join("\n") === this.rows.join("\n");
  }
  toDOM() {
    const wrap = document.createElement("div");
    wrap.className = "cm-table";
    const table = document.createElement("table");
    const cells = (row) =>
      row
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());

    const head = document.createElement("tr");
    for (const c of cells(this.rows[0])) {
      const th = document.createElement("th");
      th.textContent = c;
      head.appendChild(th);
    }
    const thead = document.createElement("thead");
    thead.appendChild(head);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const row of this.rows.slice(2)) {
      const tr = document.createElement("tr");
      for (const c of cells(row)) {
        const td = document.createElement("td");
        td.textContent = c;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }
}

class Check extends WidgetType {
  constructor(checked) {
    super();
    this.checked = checked;
  }
  eq(other) {
    return other.checked === this.checked;
  }
  toDOM() {
    const s = document.createElement("span");
    s.className = this.checked ? "cm-check on" : "cm-check";
    s.textContent = this.checked ? "☑" : "☐";
    return s;
  }
}

let baseDir = "";

export function setBaseDir(dir) {
  baseDir = dir || "";
}

const isImageLine = (text) => /^\s*(?:!\[[^\]]*\]\([^)]+\)\s*)+$/.test(text);

const resolveSrc = (src) => {
  if (!src || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src)) return src;
  try {
    return new URL(src, "file://" + baseDir + "/").href;
  } catch {
    return src;
  }
};

const fileName = (src) => decodeURIComponent(src.split(/[?#]/)[0].split("/").pop() || src);

class Figures extends WidgetType {
  constructor(items) {
    super();
    this.items = items;
  }
  eq(other) {
    return other.items.map((i) => i.src).join("|") === this.items.map((i) => i.src).join("|");
  }
  toDOM() {
    const wrap = document.createElement("div");
    wrap.className = "cm-figures";

    for (const item of this.items) {
      const pending = /^pending-/.test(item.src);
      const diagram = pending || /\.svg($|[?#])/i.test(item.src);

      const fig = document.createElement("figure");
      fig.className = "cm-figure" + (diagram ? " is-diagram" : "") + (pending ? " is-pending" : "");

      if (pending) {
        const box = document.createElement("div");
        box.className = "cm-pending";
        const bar = document.createElement("span");
        bar.className = "cm-pending-bar";
        const text = document.createElement("span");
        text.className = "cm-pending-text";
        text.textContent = "Drawing diagram…";
        box.append(bar, text);
        fig.appendChild(box);
        wrap.appendChild(fig);
        continue;
      }

      const img = document.createElement("img");
      img.src = resolveSrc(item.src);
      img.alt = item.alt || "";
      img.loading = "lazy";

      const name = document.createElement("span");
      name.className = "cm-fig-name";
      name.textContent = fileName(item.src);

      fig.append(img, name);
      wrap.appendChild(fig);
    }
    return wrap;
  }
}

const parseImages = (text) => {
  const out = [];
  for (const m of text.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)) {
    out.push({ alt: m[1], src: m[2].trim() });
  }
  return out;
};

const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new Bullet() });

function inline(list, text, offset, skip, sel) {
  const add = (from, to, kind) => {
    if (from >= to) return;
    for (let i = from; i < to; i++) if (skip[i]) return;
    for (const r of sel) if (r.from <= offset + to && r.to >= offset + from) return;
    for (let i = from; i < to; i++) skip[i] = true;
    if (kind === "hide") list.push(hide.range(offset + from, offset + to));
    else list.push(Decoration.mark({ class: kind }).range(offset + from, offset + to));
  };

  // bold, italic, code, links — inner content styled, delimiters removed
  for (const m of text.matchAll(/\*\*([^*]+)\*\*/g)) {
    add(m.index, m.index + 2, "hide");
    add(m.index + 2, m.index + 2 + m[1].length, "cm-strong");
    add(m.index + 2 + m[1].length, m.index + m[0].length, "hide");
  }
  for (const m of text.matchAll(/(?<![*\w])\*([^*\n]+)\*(?!\*)/g)) {
    add(m.index, m.index + 1, "hide");
    add(m.index + 1, m.index + 1 + m[1].length, "cm-em");
    add(m.index + 1 + m[1].length, m.index + m[0].length, "hide");
  }
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    add(m.index, m.index + 1, "hide");
    add(m.index + 1, m.index + 1 + m[1].length, "cm-code");
    add(m.index + 1 + m[1].length, m.index + m[0].length, "hide");
  }
  for (const m of text.matchAll(/\[([^\]\n]+)\]\(([^)\n]+)\)/g)) {
    add(m.index, m.index + 1, "hide");
    add(m.index + 1, m.index + 1 + m[1].length, "cm-link");
    add(m.index + 1 + m[1].length, m.index + m[0].length, "hide");
  }
}

function build(view) {
  const { state } = view;
  const sel = view.hasFocus ? state.selection.ranges : [];
  const touchedIn = (from, to) => sel.some((r) => r.from <= to && r.to >= from);
  const list = [];
  let fence = false;

  for (const visible of view.visibleRanges) {
    let lineNo = state.doc.lineAt(visible.from).number;
    const last = state.doc.lineAt(visible.to).number;

    while (lineNo <= last) {
      const line = state.doc.line(lineNo);
      const text = line.text;
      const start = line.from;
      const touched = touchedIn(start, line.to);
      const at = (cls) => list.push(Decoration.line({ class: cls }).range(start));

      if (/^\s{0,3}(```|~~~)/.test(text)) {
        at("cm-fence");
        if (!touched) list.push(hide.range(start, line.to));
        fence = !fence;
        lineNo++;
        continue;
      }
      if (fence) {
        at("cm-codeblock");
        lineNo++;
        continue;
      }

      if (!text.trim()) {
        lineNo++;
        continue;
      }

      const h = text.match(/^(#{1,6})\s+/);
      if (h) {
        at(`cm-h${h[1].length}`);
        if (!touched) list.push(hide.range(start, start + h[0].length));
        const rest = text.slice(h[0].length);
        inline(list, rest, start + h[0].length, new Array(rest.length).fill(false), sel);
        lineNo++;
        continue;
      }

      if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(text)) {
        at("cm-rule");
        if (!touched) list.push(hide.range(start, line.to));
        lineNo++;
        continue;
      }

      const q = text.match(/^\s{0,3}>\s?/);
      if (q) {
        at("cm-quote");
        if (!touched) list.push(hide.range(start, start + q[0].length));
        const rest = text.slice(q[0].length);
        inline(list, rest, start + q[0].length, new Array(rest.length).fill(false), sel);
        lineNo++;
        continue;
      }

      const task = text.match(/^(\s*)([-*+])\s+\[( |x|X)\]\s+/);
      if (task) {
        const markerFrom = start + task[1].length;
        const markerTo = start + task[0].length;
        if (!touched) {
          list.push(Decoration.replace({ widget: new Check(/x/i.test(task[3])) }).range(markerFrom, markerTo));
        }
        const rest = text.slice(task[0].length);
        inline(list, rest, start + task[0].length, new Array(rest.length).fill(false), sel);
        lineNo++;
        continue;
      }

      const b = text.match(/^(\s*)([-*+])\s+/);
      if (b) {
        if (!touched) {
          const markFrom = start + b[1].length;
          list.push(bullet.range(markFrom, markFrom + 1));
        }
        const rest = text.slice(b[0].length);
        inline(list, rest, start + b[0].length, new Array(rest.length).fill(false), sel);
        lineNo++;
        continue;
      }

      const o = text.match(/^(\s*)(\d+[.)])\s+/);
      if (o) {
        const rest = text.slice(o[0].length);
        inline(list, rest, start + o[0].length, new Array(rest.length).fill(false), sel);
        lineNo++;
        continue;
      }

      inline(list, text, start, new Array(text.length).fill(false), sel);
      lineNo++;
    }
  }

  return Decoration.set(list, true);
}

function tables(state) {
  const sel = state.selection.ranges;
  const hit = (from, to) => sel.some((r) => r.from <= to && r.to >= from);
  const list = [];
  let i = 1;

  while (i < state.doc.lines) {
    const line = state.doc.line(i);
    const next = i < state.doc.lines ? state.doc.line(i + 1) : null;
    if (isImageLine(line.text)) {
      const items = parseImages(line.text);
      let endNo = i;
      while (endNo < state.doc.lines && isImageLine(state.doc.line(endNo + 1).text)) {
        endNo++;
        items.push(...parseImages(state.doc.line(endNo).text));
      }
      const to = state.doc.line(endNo).to;
      if (!hit(line.from, to)) {
        list.push(Decoration.replace({ widget: new Figures(items), block: true }).range(line.from, to));
      }
      i = endNo + 1;
      continue;
    }

    if (/^\s*\|/.test(line.text) && next && /^\s*\|?\s*:?-{3,}/.test(next.text)) {
      const rows = [line.text, next.text];
      let endNo = i + 1;
      while (endNo < state.doc.lines && /^\s*\|/.test(state.doc.line(endNo + 1).text)) {
        endNo++;
        rows.push(state.doc.line(endNo).text);
      }
      const to = state.doc.line(endNo).to;
      if (!hit(line.from, to)) {
        list.push(Decoration.replace({ widget: new Table(rows), block: true }).range(line.from, to));
      }
      i = endNo + 1;
      continue;
    }
    i++;
  }

  return Decoration.set(list, true);
}

const tableField = StateField.define({
  create: (state) => tables(state),
  update(value, tr) {
    if (tr.docChanged || tr.selection) return tables(tr.state);
    return value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const preview = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = build(view);
    }
    update(update) {
      if (update.docChanged || update.viewportChanged || update.selectionSet) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

export function createEditor({ parent, doc, onDoc, onSave }) {
  const sourceMode = new Compartment();
  const editable = new Compartment();

  const theme = EditorView.theme({
    "&": { height: "100%" },
    ".cm-scroller": { overflow: "auto", fontFamily: "inherit" },
    ".cm-content": {
      maxWidth: "68ch",
      margin: "0 auto",
      padding: "clamp(28px, 6vh, 64px) clamp(24px, 6vw, 72px) 30vh",
      caretColor: "var(--accent)",
    },
    ".cm-line": { padding: "0" },
    "&.cm-focused": { outline: "none" },
    ".cm-cursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
    ".cm-selectionBackground, ::selection": { background: "var(--sel) !important" },
    ".cm-activeLine": { backgroundColor: "transparent" },
  });

  const state = EditorState.create({
    doc,
    extensions: [
      history(),
      drawSelection(),
      highlightSpecialChars(),
      markdown(),
      keymap.of([
        {
          key: "Mod-s",
          run: () => {
            onSave(false);
            return true;
          },
        },
        {
          key: "Mod-Shift-s",
          run: () => {
            onSave(true);
            return true;
          },
        },
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      EditorView.lineWrapping,
      sourceMode.of([]),
      editable.of(EditorView.editable.of(true)),
      tableField,
      search({ top: true }),
      keymap.of(searchKeymap),
      theme,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onDoc(update.state.doc.toString());
      }),
    ],
  });

  const view = new EditorView({ state, parent });

  // the live-preview extension is swapped out in source mode
  view.dispatch({ effects: sourceMode.reconfigure(preview) });

  return {
    view,
    get: () => view.state.doc.toString(),
    set: (text) => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: 0 },
        effects: EditorView.scrollIntoView(0, { y: "start" }),
      });
      view.scrollDOM.scrollTop = 0;
    },
    focus: () => view.focus(),
    setEditable: (on) => view.dispatch({ effects: editable.reconfigure(EditorView.editable.of(on)) }),
    sourceMode(on) {
      view.dom.classList.toggle("is-source", on);
      view.dispatch({ effects: sourceMode.reconfigure(on ? [] : preview) });
    },
  };
}
