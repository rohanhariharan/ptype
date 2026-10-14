import type { ReactNode } from "react";
import type { Section } from "../lib/types";

interface NavItem {
  id: Section;
  label: string;
  icon: ReactNode;
}

const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const Icons = {
  overview: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></svg>,
  timeline: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M4 12h16" /><circle cx="8" cy="12" r="2" /><circle cx="16" cy="12" r="2" /></svg>,
  talk: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12Z" /></svg>,
  requests: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M9 11l3 3 8-8" /><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" /></svg>,
  mcps: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></svg>,
  providers: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>,
  filesystems: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg>,
  agents: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><rect x="4" y="8" width="16" height="11" rx="3" /><path d="M12 8V4M9 13h.01M15 13h.01M2 13v3M22 13v3" /></svg>,
};

const ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: Icons.overview },
  { id: "timeline", label: "Timeline", icon: Icons.timeline },
  { id: "talk", label: "Talk", icon: Icons.talk },
  { id: "requests", label: "Requests", icon: Icons.requests },
  { id: "mcps", label: "MCPs", icon: Icons.mcps },
  { id: "providers", label: "Providers", icon: Icons.providers },
  { id: "filesystems", label: "Filesystems", icon: Icons.filesystems },
  { id: "agents", label: "Agents", icon: Icons.agents },
];

export default function Sidebar({
  active,
  onSelect,
  onSettings,
  badges,
}: {
  active: Section;
  onSelect: (s: Section) => void;
  onSettings: () => void;
  badges: Partial<Record<Section, number>>;
}) {
  return (
    <aside className="side">
      <nav className="nav">
        {ITEMS.map((it) => (
          <a
            key={it.id}
            className={active === it.id ? "active" : ""}
            onClick={() => onSelect(it.id)}
          >
            <span className="ic">{it.icon}</span>
            {it.label}
            {badges[it.id] ? <span className="badge">{badges[it.id]}</span> : null}
          </a>
        ))}
      </nav>

      <div className="side-foot">
        <button className="side-settings" onClick={onSettings}>
          <span className="ic">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.88 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
            </svg>
          </span>
          Settings
        </button>
      </div>
    </aside>
  );
}
