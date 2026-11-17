import { useEffect, useRef, useState } from "react";
import { Compartment, EditorState, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { basicSetup } from "codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { go } from "@codemirror/lang-go";
import { cpp } from "@codemirror/lang-cpp";
import { api } from "../lib/api";
import type { SurfaceRequest } from "../lib/types";
import SurfaceRefine, { type SelectionTarget } from "../components/SurfaceRefine";
import "./code-surface.css";

/** A source file the agent opens. It is editable in place, saves back to the
 *  same file, and marks the lines the agent changes with a virtual caret. */

type Mark = { from: number; to: number } | null;

const setMark = StateEffect.define<Mark>();

class AgentCaret extends WidgetType {
  toDOM() {
    const el = document.createElement("span");
    el.className = "code-agent-caret";
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

const markField = StateField.define<Mark>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setMark)) return effect.value;
    return value;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (value) => {
      if (!value) return Decoration.none;
      const ranges = [];
      if (value.to > value.from) {
        ranges.push(Decoration.mark({ class: "code-agent-hit" }).range(value.from, value.to));
      }
      ranges.push(Decoration.widget({ widget: new AgentCaret(), side: 1 }).range(value.to));
      return Decoration.set(ranges, true);
    }),
});

const setRefine = StateEffect.define<{ from: number; to: number; out?: boolean } | null>();
const refineField = StateField.define<{ from: number; to: number; out?: boolean } | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setRefine)) return effect.value;
    return value;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (value) =>
      value && value.to > value.from
        ? Decoration.set([
            Decoration.mark({
              class: value.out ? "pip-refined pip-refined-out" : "pip-refined",
            }).range(value.from, value.to),
          ])
        : Decoration.none,
    ),
});

const codeHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--ember)" },
  { tag: [tags.string, tags.special(tags.string)], color: "var(--r3)" },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--r2)" },
  { tag: tags.comment, color: "var(--faint)", fontStyle: "italic" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "var(--r4)" },
  { tag: [tags.typeName, tags.className], color: "var(--r5)" },
  { tag: [tags.propertyName, tags.attributeName], color: "var(--ink)" },
  { tag: [tags.operator, tags.punctuation], color: "var(--muted)" },
  { tag: tags.variableName, color: "var(--ink)" },
  { tag: tags.tagName, color: "var(--ember)" },
  { tag: tags.heading, color: "var(--ink)", fontWeight: "600" },
  { tag: tags.link, color: "var(--ember)" },
]);

const codeTheme = EditorView.theme({
  "&": {
    height: "100%",
    background: "var(--bg)",
    color: "var(--ink)",
    fontSize: "12.5px",
  },
  ".cm-scroller": {
    fontFamily: "var(--font-code)",
    lineHeight: "1.65",
    overflow: "auto",
  },
  ".cm-content": {
    padding: "20px 0 100px",
    caretColor: "var(--ember)",
  },
  ".cm-gutters": {
    background: "var(--bg)",
    color: "var(--faint)",
    border: "none",
    paddingRight: "6px",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 10px 0 16px",
    opacity: 0.65,
  },
  ".cm-activeLine": { background: "var(--glass)" },
  ".cm-activeLineGutter": { background: "transparent", color: "var(--ink)" },
  ".cm-selectionBackground": { background: "var(--hair-2) !important" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--ember)" },
  "&.cm-focused": { outline: "none" },
});

function languageFor(path: string): Extension {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "ts":
      return javascript({ typescript: true });
    case "tsx":
      return javascript({ jsx: true, typescript: true });
    case "js":
    case "mjs":
    case "cjs":
      return javascript();
    case "jsx":
      return javascript({ jsx: true });
    case "json":
      return json();
    case "md":
    case "mdx":
      return markdown();
    case "css":
    case "scss":
    case "less":
      return css();
    case "html":
    case "htm":
      return html();
    case "py":
      return python();
    case "rs":
      return rust();
    case "go":
      return go();
    case "c":
    case "h":
    case "cc":
    case "cpp":
    case "cxx":
    case "hpp":
      return cpp();
    default:
      return [];
  }
}

function diffRange(before: string, after: string): { from: number; beforeTo: number; afterTo: number } {
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let back = 0;
  while (
    back < before.length - from &&
    back < after.length - from &&
    before[before.length - 1 - back] === after[after.length - 1 - back]
  ) {
    back++;
  }
  return { from, beforeTo: before.length - back, afterTo: after.length - back };
}

export default function CodeSurface({ surface }: { surface: SurfaceRequest }) {
  const path = surface.path ?? "";
  const host = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const view = useRef<EditorView | null>(null);
  const wrap = useRef(new Compartment());
  const lastDisk = useRef("");
  const textRef = useRef("");
  const dirty = useRef(false);
  const applying = useRef(false);
  const firstLoad = useRef(true);
  const statusTimer = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const [wrapped, setWrapped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "saved" | "saving" | "typing" | "new" | "error">(
    "loading",
  );
  const [note, setNote] = useState<string | null>(null);

  async function persist(next: string) {
    if (!path) return;
    try {
      const result = await api.writeText(path, next);
      if (!result.ok) {
        setNote(result.output ?? "Could not save this file.");
        setStatus("error");
        return;
      }
      lastDisk.current = next;
      dirty.current = false;
      setNote(null);
      setStatus("saved");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }

  function scheduleSave(next: string) {
    dirty.current = true;
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void persist(next), 650);
  }

  function applyRemote(next: string, live: boolean) {
    const editor = view.current;
    if (!editor) return;
    const before = editor.state.doc.toString();
    lastDisk.current = next;
    textRef.current = next;
    if (before === next) return;

    const range = diffRange(before, next);
    const wide = range.afterTo - range.from > 2800;
    const at = Math.min(range.afterTo, next.length);

    applying.current = true;
    editor.dispatch({
      changes: {
        from: range.from,
        to: range.beforeTo,
        insert: next.slice(range.from, range.afterTo),
      },
      effects: live
        ? [
            setMark.of({ from: wide ? at : range.from, to: wide ? at : range.afterTo }),
            EditorView.scrollIntoView(at, { y: "center" }),
          ]
        : [],
    });
    applying.current = false;

    dirty.current = false;
    setPending(null);
    setNote(null);
    setStatus(live ? "typing" : "saved");

    if (statusTimer.current != null) window.clearTimeout(statusTimer.current);
    if (live) {
      statusTimer.current = window.setTimeout(() => {
        const current = view.current;
        if (current) current.dispatch({ effects: setMark.of(null) });
        setStatus((value) => (value === "typing" ? "saved" : value));
      }, 1800);
    }
  }

  // Build the editor once per file.
  useEffect(() => {
    const mount = host.current;
    if (!mount) return;

    firstLoad.current = true;
    lastDisk.current = "";
    textRef.current = "";
    dirty.current = false;
    setStatus("loading");
    setNote(null);
    setPending(null);

    const created = new EditorView({
      state: EditorState.create({
        doc: "",
        extensions: [
          basicSetup,
          languageFor(path),
          syntaxHighlighting(codeHighlight),
          codeTheme,
          markField,
          refineField,
          wrap.current.of([]),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const next = update.state.doc.toString();
            textRef.current = next;
            if (applying.current) return;
            setStatus("saving");
            scheduleSave(next);
            window.setTimeout(() => {
              const editor = view.current;
              if (editor) editor.dispatch({ effects: setMark.of(null) });
            }, 0);
          }),
        ],
      }),
      parent: mount,
    });
    view.current = created;

    return () => {
      if (saveTimer.current != null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
        if (dirty.current) void persist(textRef.current);
      }
      created.destroy();
      view.current = null;
      if (statusTimer.current != null) window.clearTimeout(statusTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  // Follow the file while the agent works on it.
  useEffect(() => {
    if (!path) return;
    let alive = true;

    const load = async () => {
      try {
        const result = await api.readText(path);
        if (!alive) return;

        if (!result.ok) {
          const missing = /ENOENT|no such file|not found/i.test(result.output ?? "");
          if (missing) {
            setNote("Waiting for this file to exist.");
            setStatus((value) => (value === "saved" || value === "saving" || value === "typing" ? value : "new"));
            return;
          }
          setNote(result.output ?? "Could not read this file.");
          setStatus("error");
          return;
        }

        if (result.text === lastDisk.current) {
          if (firstLoad.current) {
            firstLoad.current = false;
            setStatus((value) => (value === "loading" ? "saved" : value));
          }
          return;
        }

        if (dirty.current) {
          setPending(result.text);
          return;
        }

        applyRemote(result.text, !firstLoad.current);
        firstLoad.current = false;
      } catch (e) {
        if (alive) {
          setNote(e instanceof Error ? e.message : String(e));
          setStatus("error");
        }
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 700);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  async function copy() {
    const text = view.current?.state.doc.toString() ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard may be blocked; the code is still selectable */
    }
  }

  function toggleWrap() {
    const editor = view.current;
    if (!editor) return;
    const next = !wrapped;
    setWrapped(next);
    editor.dispatch({
      effects: wrap.current.reconfigure(next ? EditorView.lineWrapping : []),
    });
  }

  function applyCodeRefine(from: number, to: number, next: string) {
    const editor = view.current;
    if (!editor) return;
    const end = from + next.length;
    editor.dispatch({
      changes: { from, to, insert: next },
      selection: { anchor: end },
      effects: setRefine.of({ from, to: end }),
    });
    window.setTimeout(() => {
      const live = view.current;
      if (!live) return;
      const tail = Math.min(end, live.state.doc.length);
      live.dispatch({ effects: setRefine.of({ from: Math.min(from, tail), to: tail, out: true }) });
      window.setTimeout(() => {
        const current = view.current;
        if (current) current.dispatch({ effects: setRefine.of(null) });
      }, 280);
    }, 900);
  }

  function getSelectionTarget(): SelectionTarget | null {
    const editor = view.current;
    if (!editor) return null;
    const { from, to } = editor.state.selection.main;
    if (from === to) return null;
    const text = editor.state.sliceDoc(from, to);
    if (!text.trim()) return null;
    return { text, apply: (next) => applyCodeRefine(from, to, next) };
  }

  function getCaretTarget(): SelectionTarget {
    const editor = view.current;
    const selection = editor?.state.selection.main;
    const from = selection?.from ?? 0;
    const to = selection?.to ?? from;
    return { text: "", apply: (next) => applyCodeRefine(from, to, next) };
  }

  if (!path) {
    return (
      <div className="surface">
        <div className="surface-empty">
          This code surface has no file. The agent can pass a path when it opens it.
        </div>
      </div>
    );
  }

  return (
    <div className="surface code-surface" ref={surfaceRef}>
      {pending ? (
        <div className="md-banner">
          <span>Pip changed this file while you were editing.</span>
          <button
            className="btn btn-sm"
            onClick={() => {
              dirty.current = false;
              applyRemote(pending!, true);
            }}
          >
            Load Pip's version
          </button>
          <button className="btn btn-sm" onClick={() => setPending(null)}>
            Keep mine
          </button>
        </div>
      ) : null}

      <div className="code-host" ref={host} />
      {note ? <div className="code-note">{note}</div> : null}

      <div className="code-float">
        {status === "typing" ? (
          <span className="code-live">
            <span className="surface-dot" /> Typecode is editing
          </span>
        ) : status === "saving" ? (
          <span className="code-live">saving</span>
        ) : null}
        <button className="btn btn-sm code-btn" onClick={toggleWrap}>
          {wrapped ? "No wrap" : "Wrap"}
        </button>
        <button className="btn btn-sm code-btn" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <SurfaceRefine
        kind="code"
        rootRef={surfaceRef}
        getSelection={getSelectionTarget}
        getCaret={getCaretTarget}
      />
    </div>
  );
}
