import { useEffect, useState } from "react";
import { api } from "../lib/api";
import Icon from "../components/Icon";
import { Add01Icon, Cancel01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import type { TodoItem } from "../lib/types";

/**
 * The todo list: what is left to do, in plain lines. It survives a restart
 * because it is the one list worth keeping, and the agent reads the same one.
 */
export default function Todo() {
  const [items, setItems] = useState<TodoItem[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void api
      .todos()
      .then((r) => setItems(r.items))
      .catch(() => setError("Could not read the list."))
      .finally(() => setLoaded(true));
    // The agent edits the same list; pick its changes up when the tab is seen.
    const onFocus = () => {
      void api.todos().then((r) => setItems(r.items)).catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  async function add() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    try {
      const r = await api.addTodo(text);
      setItems(r.items);
    } catch {
      setDraft(text);
      setError("Could not add that.");
    }
  }

  async function toggle(item: TodoItem) {
    setItems((cur) => cur.map((t) => (t.id === item.id ? { ...t, done: !t.done } : t)));
    try {
      const r = await api.updateTodo(item.id, { done: !item.done });
      setItems(r.items);
    } catch {
      setItems((cur) => cur.map((t) => (t.id === item.id ? item : t)));
    }
  }

  async function remove(item: TodoItem) {
    setItems((cur) => cur.filter((t) => t.id !== item.id));
    try {
      const r = await api.removeTodo(item.id);
      setItems(r.items);
    } catch {
      setItems((cur) => [...cur, item].sort((a, b) => b.created - a.created));
    }
  }

  async function clearDone() {
    try {
      const r = await api.clearTodos();
      setItems(r.items);
    } catch {
      /* leave the list as it is */
    }
  }

  const open = items.filter((t) => !t.done);
  const done = items.filter((t) => t.done);

  return (
    <div className="page-inner stack">
      <div className="toolbar" style={{ alignItems: "center" }}>
        <h1 className="page-title">Todo</h1>
        <span className="spacer" style={{ flex: 1 }} />
        {done.length ? (
          <button className="btn btn-sm" onClick={() => void clearDone()}>
            Clear {done.length} done
          </button>
        ) : null}
      </div>

      <form
        className="todo-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="What is left to do?"
          aria-label="New todo"
          spellCheck={false}
        />
        <button className="btn btn-sm" type="submit" disabled={!draft.trim()} aria-label="Add">
          <Icon icon={Add01Icon} size={15} />
        </button>
      </form>

      {error ? <p className="todo-error">{error}</p> : null}

      {!loaded ? null : items.length === 0 ? (
        <p className="todo-empty">
          Nothing on the list. Add a line above, or ask in a chat and it lands here.
        </p>
      ) : (
        <div className="todo-list">
          {[...open, ...done].map((item) => (
            <div key={item.id} className={`todo-row${item.done ? " done" : ""}`}>
              <button
                className="todo-check"
                role="checkbox"
                aria-checked={item.done}
                aria-label={item.done ? `Reopen ${item.text}` : `Finish ${item.text}`}
                onClick={() => void toggle(item)}
              >
                {item.done ? <Icon icon={CheckmarkCircle02Icon} size={16} /> : null}
              </button>
              <span className="todo-text">{item.text}</span>
              <button className="todo-remove" aria-label={`Remove ${item.text}`} onClick={() => void remove(item)}>
                <Icon icon={Cancel01Icon} size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
