import { useState, type DragEvent } from "react";

export interface SidebarEntryMeta {
  id: string;
  label: string;
  kind: "section" | "group";
}

/** Manage which entries live in the sidebar and their order. Changes are live —
 *  there is no save button, so closing the sheet keeps exactly what you see. */
export default function SidebarSettings({
  entries,
  order,
  defaultOrder,
  onChange,
  onClose,
}: {
  entries: SidebarEntryMeta[];
  order: string[];
  defaultOrder: string[];
  onChange: (next: string[]) => void;
  onClose: () => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const byId = new Map(entries.map((e) => [e.id, e]));
  const current = order.map((id) => byId.get(id)).filter((e): e is SidebarEntryMeta => !!e);
  const available = entries.filter((e) => !order.includes(e.id));

  function place(id: string, beforeId?: string) {
    if (!byId.has(id) || beforeId === id) return;
    const next = order.filter((entry) => entry !== id);
    if (beforeId && next.includes(beforeId)) {
      next.splice(next.indexOf(beforeId), 0, id);
    } else {
      next.push(id);
    }
    onChange(next);
  }

  function remove(id: string) {
    onChange(order.filter((entry) => entry !== id));
  }

  function start(e: DragEvent, id: string) {
    setDragId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  }

  function end() {
    setDragId(null);
    setOver(null);
  }

  function drop(e: DragEvent, beforeId?: string) {
    e.preventDefault();
    e.stopPropagation();
    const id = dragId || e.dataTransfer.getData("text/plain");
    if (!id) return;
    place(id, beforeId);
    end();
  }

  function dropAway(e: DragEvent) {
    e.preventDefault();
    const id = dragId || e.dataTransfer.getData("text/plain");
    if (id && order.includes(id)) remove(id);
    end();
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel sidebar-config" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Customize sidebar</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={() => onChange(defaultOrder)}>
            Reset
          </button>
          <button className="btn-icon" onClick={onClose} aria-label="Close sidebar settings">
            ✕
          </button>
        </div>

        <div className="modal-body">
          <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>
            Drag items between the columns. Reorder the left column by dragging. Drop into <b>Available</b> to hide an item.
          </p>

          <div className="sidebar-config-grid">
            <section>
              <div className="sb-col-head">
                <span>In the sidebar</span>
                <span>{current.length}</span>
              </div>
              <div
                className={`sb-drop${over === "__side__" ? " over" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver("__side__");
                }}
                onDrop={(e) => drop(e)}
              >
                {current.length === 0 ? (
                  <div className="sb-empty">Drag items here to pin them.</div>
                ) : (
                  current.map((entry) => (
                    <div
                      className={`sb-row${over === entry.id ? " over" : ""}${entry.kind === "group" ? " group" : ""}`}
                      key={entry.id}
                      draggable
                      onDragStart={(e) => start(e, entry.id)}
                      onDragEnd={end}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOver(entry.id);
                      }}
                      onDrop={(e) => drop(e, entry.id)}
                    >
                      <span className="sb-grip" aria-hidden="true">⋮⋮</span>
                      <span className="sb-label">{entry.label}</span>
                      <span className="sb-kind">{entry.kind === "group" ? "group" : "view"}</span>
                      <button
                        className="btn-icon sb-remove"
                        title={`Remove ${entry.label}`}
                        aria-label={`Remove ${entry.label}`}
                        onClick={() => remove(entry.id)}
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section>
              <div className="sb-col-head">
                <span>Available</span>
                <span>{available.length}</span>
              </div>
              <div
                className={`sb-drop available${over === "__away__" ? " over" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver("__away__");
                }}
                onDrop={dropAway}
              >
                {available.length === 0 ? (
                  <div className="sb-empty">Everything is in the sidebar.</div>
                ) : (
                  available.map((entry) => (
                    <div
                      className="sb-row"
                      key={entry.id}
                      draggable
                      onDragStart={(e) => start(e, entry.id)}
                      onDragEnd={end}
                    >
                      <span className="sb-grip" aria-hidden="true">⋮⋮</span>
                      <span className="sb-label">{entry.label}</span>
                      <span className="sb-kind">{entry.kind === "group" ? "group" : "view"}</span>
                      <button
                        className="btn-icon sb-add"
                        title={`Add ${entry.label}`}
                        aria-label={`Add ${entry.label}`}
                        onClick={() => place(entry.id)}
                      >
                        +
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          <div className="toolbar">
            <span className="faint" style={{ fontSize: 12 }}>
              Changes apply immediately. Drag an item to the right to hide it.
            </span>
            <span className="spacer" style={{ flex: 1 }} />
            <button className="btn btn-primary btn-sm" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
