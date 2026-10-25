import { useState, type CSSProperties } from "react";
import Markdown from "./Markdown";
import type { MemoryEntry } from "../lib/types";

const TILT = [-7, 4, -3, 6, -5, 3, -8, 5];

function titleOf(m: MemoryEntry): string {
  const heading = /^\s{0,3}#{1,4}\s+(.+)$/m.exec(m.text);
  if (heading) return heading[1].replace(/[*`]/g, "").trim();
  const line = m.text.split("\n").find((l) => l.trim());
  return (line ?? m.kind)
    .replace(/^\s*[-*]\s+/, "")
    .replace(/[*`#>]/g, "")
    .trim()
    .slice(0, 64);
}

function snippetOf(m: MemoryEntry): string {
  const text = m.text.trim();
  const heading = /^\s{0,3}#{1,4}\s+.+$/m.exec(text);
  // Drop whichever line became the title so the sheet doesn't repeat itself.
  const body = heading
    ? text.replace(heading[0], " ")
    : text.replace(/^.*$/m, " ");
  return body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`>#-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/**
 * What Pip wrote, as a spread of paper files: one sheet per memory, fanned out,
 * with a small title card below linking the stack to its project and chat.
 */
export default function MemoryPapers({
  memories,
  projectName,
  onOpenProject,
  onOpenConversation,
}: {
  memories: MemoryEntry[];
  projectName?: (id: string) => string | undefined;
  onOpenProject?: (id: string) => void;
  onOpenConversation?: (memory: MemoryEntry) => void;
}) {
  const [open, setOpen] = useState<MemoryEntry | null>(null);
  if (!memories.length) return null;

  const projectId = memories.find((m) => m.project_id)?.project_id ?? null;
  const conversation = memories.find((m) => m.conversation_id) ?? null;
  const project = projectId ? projectName?.(projectId) ?? projectId : null;
  const count = memories.length;

  return (
    <div className="mempapers">
      <div className={`mem-deck${count === 1 ? " single" : ""}`}>
        {memories.map((m, i) => (
          <button
            key={m.id}
            className="mem-paper"
            style={{
              "--tilt": `${count === 1 ? -2 : TILT[i % TILT.length]}deg`,
              zIndex: i,
            } as CSSProperties}
            onClick={() => setOpen(m)}
            title={titleOf(m)}
          >
            <span className="mem-paper-kind">{m.kind}</span>
            <span className="mem-paper-title">{titleOf(m)}</span>
            <span className="mem-paper-snippet">{snippetOf(m)}</span>
            <span className="mem-paper-foot">
              {m.file ? m.file.split("/").pop() : m.id}
            </span>
          </button>
        ))}
      </div>

      <div className={`mem-titlecard${count === 1 ? " single" : ""}`}>
        <span className="mem-tc-kicker">Memory</span>
        <span className="mem-tc-count">
          {count} file{count === 1 ? "" : "s"}
        </span>
        <span className="mem-tc-links">
          {projectId ? (
            <button className="mem-link" onClick={() => onOpenProject?.(projectId)}>
              Project · {project}
            </button>
          ) : (
            <span className="mem-link muted">Global</span>
          )}
          {conversation ? (
            <button className="mem-link" onClick={() => onOpenConversation?.(conversation)}>
              Conversation · {conversation.conversation_title || conversation.conversation_id}
            </button>
          ) : null}
        </span>
      </div>

      {open ? (
        <div className="mem-modal" onClick={() => setOpen(null)}>
          <div className="mem-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="toolbar">
              <div className="mono mem-modal-path">{open.file ?? open.id}</div>
              <span style={{ flex: 1 }} />
              <button className="btn btn-sm" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
            <div className="hr" />
            <Markdown text={open.text} />
            <div className="faint mem-modal-foot">
              updated {new Date(open.updated_at).toLocaleString()}
              {open.agent ? ` · ${open.agent}` : ""}
              {open.conversation_title ? ` · from “${open.conversation_title}”` : ""}
              {open.project_id ? ` · ${projectName?.(open.project_id) ?? open.project_id}` : ""}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
