import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

export interface Command {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  hint?: string;
  run: () => void;
}

export default function CommandPalette({
  onClose,
  commands,
}: {
  onClose: () => void;
  commands: Command[];
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => input.current?.focus(), 0);
    return () => window.clearTimeout(t);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) =>
      `${c.label} ${c.group} ${c.keywords ?? ""}`.toLowerCase().includes(q),
    );
  }, [commands, query]);

  function run(command: Command | undefined) {
    if (!command) return;
    onClose();
    command.run();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      run(filtered[selected]);
    }
  }

  let group = "";

  return (
    <div className="cmd-backdrop" onMouseDown={onClose}>
      <div
        className="cmd panel"
        role="dialog"
        aria-modal="true"
        aria-label="Jump to a section or action"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cmd-search">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
          <input
            ref={input}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Jump to a section or action…"
            aria-label="Search sections and actions"
          />
          <span className="keycap">esc</span>
        </div>

        <div className="cmd-list" role="listbox" aria-label="Commands">
          {filtered.length === 0 ? (
            <div className="cmd-empty">No match. Try “requests”, “new” or “mesh”.</div>
          ) : (
            filtered.map((command, i) => {
              const showGroup = command.group !== group;
              group = command.group;
              return (
                <Fragment key={command.id}>
                  {showGroup ? <div className="cmd-group">{command.group}</div> : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={i === selected}
                    className={`cmd-item${i === selected ? " sel" : ""}`}
                    onMouseMove={() => setSelected(i)}
                    onClick={() => run(command)}
                  >
                    <span className="cmd-label">{command.label}</span>
                    {command.hint ? <span className="cmd-hint">{command.hint}</span> : null}
                  </button>
                </Fragment>
              );
            })
          )}
        </div>
        <div className="cmd-foot">
          <span>⌘K or Ctrl+C</span>
          <span>↑↓ select · ↵ run · esc close</span>
        </div>
      </div>
    </div>
  );
}
