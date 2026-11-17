import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import type { ChatTodo } from "../lib/types";

/**
 * This chat's list, beside the prompt bar. The agent fills it with
 * `typecode-todo`; the person reads it and cannot tick anything — the checks
 * are the agent's account of its own work.
 *
 * Collapsed, it is one thin strip on the bottom edge; open, the rows float up
 * over the transcript so the prompt bar never moves.
 */
export default function ChatTodoIsland({ chatId, busy }: { chatId: string; busy: boolean }) {
  const [items, setItems] = useState<ChatTodo[]>([]);
  // Collapsed is the resting state: the bottom edge keeps one line of progress
  // until the person opens the list.
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("typecode.chatTodos.collapsed") !== "0",
  );

  const load = useCallback(() => {
    if (!chatId) return;
    void api
      .chatTodos(chatId)
      .then((r) => setItems(r.items))
      .catch(() => {});
  }, [chatId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  // While a turn runs the agent is writing to the list; read it as it changes.
  useEffect(() => {
    if (!busy) {
      load();
      return;
    }
    const timer = window.setInterval(load, 1500);
    return () => window.clearInterval(timer);
  }, [busy, load]);

  useEffect(() => {
    localStorage.setItem("typecode.chatTodos.collapsed", collapsed ? "1" : "0");
  }, [collapsed]);

  // Nothing to show until the agent has put something on the list.
  if (!items.length) return null;

  const done = items.filter((item) => item.done).length;

  return (
    <div className={`todo-island${collapsed ? " collapsed" : ""}`}>
      <div className="island-head">
        <span className="island-bar" aria-hidden="true">
          {items.map((item, i) => (
            <i key={`${item.name}-${i}`} className={item.done ? "on" : ""} />
          ))}
        </span>
        <span className="island-count" aria-hidden="true">
          {done}/{items.length}
        </span>
        <button
          type="button"
          className="island-chev"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? "Show this chat's todos" : "Hide this chat's todos"}
          aria-expanded={!collapsed}
        >
          <span className={`chev${collapsed ? " up" : " down"}`} aria-hidden="true" />
        </button>
      </div>

      {collapsed ? null : (
        <div className="island-rows">
          {items.map((item, i) => (
            <div className={`island-row${item.done ? " done" : ""}`} key={`${item.name}-${i}`}>
              <span
                className="island-check"
                role="checkbox"
                aria-checked={item.done}
                aria-disabled="true"
                aria-label={item.name}
              >
                {item.done ? "✓" : ""}
              </span>
              <span className="island-text">
                <span className="island-name">{item.name}</span>
                {item.description ? <span className="island-desc">{item.description}</span> : null}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
