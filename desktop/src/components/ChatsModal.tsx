import { useEffect, useMemo, useRef, useState } from "react";
import { BubbleChatIcon, Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { api } from "../lib/api";
import type { ChatSearchHit, ChatSummary } from "../lib/types";
import Icon from "./Icon";
import ProjectIcon from "./ProjectIcon";

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayLabel(ts: number): string {
  const today = startOfDay(Date.now());
  const day = startOfDay(ts);
  if (day === today) return "Today";
  if (day === today - 86_400_000) return "Yesterday";
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: new Date(ts).getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ChatsModal({
  projectId,
  projectTitle,
  onClose,
  onOpen,
  onNew,
}: {
  projectId: string;
  projectTitle?: string;
  onClose: () => void;
  onOpen: (chat: ChatSummary) => void;
  onNew: () => void;
}) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [hits, setHits] = useState<ChatSearchHit[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void api
      .chats(projectId)
      .then((r) => {
        if (alive) setChats(r.chats);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [projectId]);

  useEffect(() => {
    search.current?.focus();
  }, []);

  // Search the transcript, not just the titles. Two characters is enough to be
  // useful and not enough to fire on every keystroke.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      void api
        .searchChats(q)
        .then((r) => {
          if (!alive) return;
          const seen = new Set<string>();
          setHits(
            r.results.filter((hit) => {
              if (hit.project_id !== projectId || seen.has(hit.chat_id)) return false;
              seen.add(hit.chat_id);
              return true;
            }),
          );
        })
        .catch(() => {
          if (alive) setHits([]);
        });
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query, projectId]);

  async function removeChat(chat: ChatSummary) {
    if (confirmDelete !== chat.id) {
      setConfirmDelete(chat.id);
      return;
    }
    setConfirmDelete(null);
    setSaving(true);
    setError("");
    try {
      await api.deleteChat(chat.id);
      setChats((cur) => cur.filter((c) => c.id !== chat.id));
      setHits((cur) => cur.filter((hit) => hit.chat_id !== chat.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = chats.filter((chat) => !q || chat.title.toLowerCase().includes(q));
    const buckets = new Map<string, ChatSummary[]>();
    for (const chat of filtered) {
      const key = dayLabel(chat.updated_at);
      const list = buckets.get(key) ?? [];
      list.push(chat);
      buckets.set(key, list);
    }
    return [...buckets.entries()];
  }, [chats, query]);

  async function saveRename(chat: ChatSummary) {
    const title = renameValue.replace(/\s+/g, " ").trim();
    if (!title || title === chat.title) {
      setRenaming(null);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await api.renameChat(chat.id, title);
      setChats((cur) => cur.map((c) => (c.id === chat.id ? saved.chat : c)));
      setRenaming(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel chats-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="chats-title">
            <ProjectIcon seed={projectId} size={22} />
            <div>
              <h2>{projectTitle ?? "This project"}</h2>
            </div>
          </div>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn btn-sm" onClick={onNew}>
            New chat
          </button>
          <button className="btn-icon" onClick={onClose} aria-label="Close chats">
            <Icon icon={Cancel01Icon} size={16} />
          </button>
        </div>

        <div className="chats-search">
          <Icon icon={Search01Icon} size={15} />
          <input
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
          />
          {query ? (
            <button className="chats-clear" onClick={() => setQuery("")} aria-label="Clear search">
              ×
            </button>
          ) : null}
        </div>

        {error ? <div className="chats-error">{error}</div> : null}

        <div className="chats-body">
          {loading ? (
            <div className="chats-empty">reading chats…</div>
          ) : groups.length === 0 && hits.length === 0 ? (
            <div className="chats-empty">
              {query ? "No chats match that search." : "No saved chats yet. Send a message to start one."}
            </div>
          ) : (
            <>
              {groups.map(([label, list]) => (
                <section className="chats-group" key={label}>
                  <div className="chats-group-label">{label}</div>
                  {list.map((chat) => (
                    <div className={`chat-row${renaming === chat.id ? " renaming" : ""}`} key={chat.id}>
                      {renaming === chat.id ? (
                        <>
                          <input
                            className="chat-rename-input"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void saveRename(chat);
                              if (e.key === "Escape") setRenaming(null);
                            }}
                            disabled={saving}
                            autoFocus
                          />
                          <button className="btn btn-sm" onClick={() => void saveRename(chat)} disabled={saving}>
                            Save
                          </button>
                          <button className="btn btn-sm" onClick={() => setRenaming(null)} disabled={saving}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button className="chat-open" onClick={() => onOpen(chat)}>
                            <span className="chat-row-icon">
                              <Icon icon={BubbleChatIcon} size={14} />
                            </span>
                            <span className="chat-row-name">{chat.title}</span>
                            <span className="chat-row-meta">{clock(chat.updated_at)}</span>
                          </button>
                          <button
                            className="btn btn-sm chat-rename"
                            onClick={() => {
                              setRenaming(chat.id);
                              setRenameValue(chat.title);
                            }}
                          >
                            Rename
                          </button>
                          <button
                            className={`btn btn-sm chat-delete${confirmDelete === chat.id ? " on" : ""}`}
                            onClick={() => void removeChat(chat)}
                            disabled={saving}
                          >
                            {confirmDelete === chat.id ? "Delete?" : "Delete"}
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </section>
              ))}

              {hits.length ? (
                <section className="chats-group">
                  <div className="chats-group-label">In the transcript</div>
                  {hits.map((hit) => {
                    const chat = chats.find((c) => c.id === hit.chat_id);
                    return (
                      <button
                        className="chat-hit"
                        key={`${hit.chat_id}:${hit.ts}`}
                        onClick={() => chat && onOpen(chat)}
                        disabled={!chat}
                      >
                        <span className="chat-hit-title">{hit.title}</span>
                        <span className="chat-hit-snippet">{hit.snippet}</span>
                      </button>
                    );
                  })}
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
