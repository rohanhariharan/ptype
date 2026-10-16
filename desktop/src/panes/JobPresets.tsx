import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { DEFAULT_PROMPT_ROOT } from "../lib/jobs";
import type { JobPreset } from "../lib/types";

/** Manage Pips → Job Presets: design the prompt root and the presets that get
 *  appended into it. Changes persist to the engine (debounced). */
export default function JobPresets({ onChanged }: { onChanged: () => void }) {
  const [root, setRoot] = useState(DEFAULT_PROMPT_ROOT);
  const [items, setItems] = useState<JobPreset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const rootTimer = useRef<number | null>(null);
  const itemTimers = useRef<Record<string, number>>({});

  useEffect(() => {
    void api
      .presets()
      .then((r) => {
        setRoot(r.root);
        setItems(r.presets);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    return () => {
      if (rootTimer.current) clearTimeout(rootTimer.current);
      Object.values(itemTimers.current).forEach((t) => clearTimeout(t));
    };
  }, []);

  function flash() {
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1000);
  }

  function editRoot(value: string) {
    setRoot(value);
    if (rootTimer.current) clearTimeout(rootTimer.current);
    rootTimer.current = window.setTimeout(() => {
      void api.setPromptRoot(value).then(flash).catch(() => {});
      onChanged();
    }, 400);
  }

  function editItem(id: string, patch: Partial<JobPreset>) {
    setItems((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    clearTimeout(itemTimers.current[id]);
    itemTimers.current[id] = window.setTimeout(() => {
      void api.updatePreset(id, { label: patch.label, prompt: patch.prompt }).then(flash).catch(() => {});
      onChanged();
    }, 400);
  }

  async function add() {
    try {
      const p = await api.createPreset("New preset", "Describe what this pip should do.");
      setItems((list) => [...list, p]);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function remove(id: string) {
    try {
      await api.deletePreset(id);
      setItems((list) => list.filter((p) => p.id !== id));
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="page-inner stack">
      <div className="panel pad stack sm">
        <div className="toolbar">
          <span className="kicker">prompt root</span>
          <span className="spacer" style={{ flex: 1 }} />
          {saved ? <span className="pill ok">saved</span> : null}
        </div>
        <textarea className="input preset-text" rows={5} value={root} onChange={(e) => editRoot(e.target.value)} spellCheck={false} />
        <div className="faint" style={{ fontSize: 12 }}>
          Placeholders: <span className="mono">{"{role}"}</span> the preset body, <span className="mono">{"{file}"}</span> the workspace,{" "}
          <span className="mono">{"{project hash}"}</span> the project id.
        </div>
      </div>

      <div className="toolbar">
        <h2 style={{ fontSize: 20 }}>Presets</h2>
        <span className="faint" style={{ fontSize: 12.5 }}>
          {items.length}
        </span>
        <span className="spacer" style={{ flex: 1 }} />
        <button className="btn btn-primary btn-sm" onClick={() => void add()}>
          Add preset
        </button>
      </div>

      {error ? (
        <div className="panel" style={{ padding: 12, color: "var(--ember)" }}>
          {error}
        </div>
      ) : null}

      <div className="grid-2">
        {items.map((p) => (
          <div className="panel pad stack sm" key={p.id}>
            <div className="toolbar">
              <input
                className="input grow"
                style={{ fontWeight: 600 }}
                value={p.label}
                onChange={(e) => editItem(p.id, { label: e.target.value })}
                aria-label="preset label"
              />
              <button className="btn-icon" title="Delete preset" onClick={() => void remove(p.id)}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <textarea
              className="input preset-text"
              rows={4}
              value={p.prompt}
              onChange={(e) => editItem(p.id, { prompt: e.target.value })}
              spellCheck={false}
            />
            <span className="faint mono" style={{ fontSize: 11 }}>
              key · {p.key}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
