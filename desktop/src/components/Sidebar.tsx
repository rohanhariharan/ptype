import { useEffect, useState, type ReactNode } from "react";
import type { Section } from "../lib/types";
import MotifMark from "./MotifMark";
import SidebarSettings, { type SidebarEntryMeta } from "./SidebarSettings";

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
  pips: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M12 3s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3.6 2.6-5.1C10.2 7.4 12 5.6 12 3Z" /><path d="M12 14.5a2.2 2.2 0 0 1-2.2-2.2c0-.9.5-1.6 1.2-2.2.5.6 1 .8 1.3 1.3.2.3.2.6.2.9" /></svg>,
  mcps: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></svg>,
  providers: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>,
  filesystems: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg>,
  agents: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><rect x="4" y="8" width="16" height="11" rx="3" /><path d="M12 8V4M9 13h.01M15 13h.01M2 13v3M22 13v3" /></svg>,
  background: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5-3.5Z" /></svg>,
  vectors: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M5 19 19 5" /><path d="M13 5h6v6" /></svg>,
  rag: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><ellipse cx="12" cy="5.5" rx="7" ry="3" /><path d="M5 5.5v13c0 1.66 3.13 3 7 3s7-1.34 7-3v-13" /><path d="M5 12c0 1.66 3.13 3 7 3s7-1.34 7-3" /></svg>,
  marketplace: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M4 9l1.4-4.2A1 1 0 0 1 6.35 4h11.3a1 1 0 0 1 .95.8L20 9" /><path d="M4 9h16" /><path d="M6 9v10h12V9" /><path d="M10 19v-4h4v4" /></svg>,
  brain: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" /><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" /><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" /></svg>,
  puzzle: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" /></svg>,
  user: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" /></svg>,
  tachyon: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="12" cy="4.6" r="2.2" /><circle cx="5" cy="18.5" r="2.2" /><circle cx="19" cy="18.5" r="2.2" /><path d="M10.6 6.4 6.4 16.4M13.4 6.4l4.2 10M7.2 18.5h9.6" /></svg>,
  mesh: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="12" cy="5" r="2.1" /><circle cx="5" cy="17" r="2.1" /><circle cx="19" cy="17" r="2.1" /><path d="M10.5 6.8 6.5 15.2M13.5 6.8l4 8.4M7 17h10" /></svg>,
  sync: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8" /><path d="M20 4v4h-4" /><path d="M20 12a8 8 0 0 1-13.7 5.7L4 16" /><path d="M4 20v-4h4" /></svg>,
  ledger: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>,
  tasks: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><path d="M4 6l1.6 1.6L9 4.2" /><path d="M4 12l1.6 1.6L9 10.2" /><path d="M4 18l1.6 1.6L9 16.2" /><path d="M11 6h9M11 12h9M11 18h9" /></svg>,
  graph: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><circle cx="6" cy="6" r="2.1" /><circle cx="18" cy="6" r="2.1" /><circle cx="12" cy="18" r="2.1" /><path d="M8 6h8M7 7.7l4 8.4M17 7.7l-4 8.4" /></svg>,
  table: <svg viewBox="0 0 24 24" width="18" height="18" {...s}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9.5h18M3 15h18M9 4v16M15 4v16" /></svg>,
};

const ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: Icons.overview },
  { id: "talk", label: "Talk", icon: Icons.talk },
  { id: "requests", label: "Requests", icon: Icons.requests },
  { id: "pips", label: "Pips", icon: Icons.pips },
  { id: "mcps", label: "MCPs", icon: Icons.mcps },
  { id: "providers", label: "Providers", icon: Icons.providers },
  { id: "filesystems", label: "Filesystems", icon: Icons.filesystems },
  { id: "background", label: "Background", icon: Icons.background },
];

const GROUPS = [
  { id: "memory", label: "memory", icon: Icons.brain },
  { id: "plugins", label: "plugins", icon: Icons.puzzle },
  { id: "tachyon", label: "tachyon", icon: Icons.tachyon },
];

const ITEM_BY_ID = new Map<string, NavItem>(ITEMS.map((item) => [item.id, item]));
const GROUP_BY_ID = new Map<string, (typeof GROUPS)[number]>(GROUPS.map((group) => [group.id, group]));
const META: SidebarEntryMeta[] = [
  ...ITEMS.map((item) => ({ id: item.id, label: item.label, kind: "section" as const })),
  ...GROUPS.map((group) => ({ id: group.id, label: group.label, kind: "group" as const })),
];
const META_BY_ID = new Map(META.map((entry) => [entry.id, entry]));
const DEFAULT_ORDER = ["overview", "talk", "requests", "pips"];
const LEGACY_DEFAULT_ORDER = [
  "overview", "talk", "requests", "pips", "mcps", "providers", "filesystems",
  "background", "memory", "plugins", "tachyon",
];
const ORDER_KEY = "ptype.sidebar.order.v2";
const LEGACY_ORDER_KEY = "ptype.sidebar.order.v1";

function parseOrder(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((id): id is string => typeof id === "string" && META_BY_ID.has(id));
  } catch {
    return null;
  }
}

function readOrder(): string[] {
  try {
    const current = parseOrder(localStorage.getItem(ORDER_KEY));
    if (current) return current;
    const legacy = parseOrder(localStorage.getItem(LEGACY_ORDER_KEY));
    if (legacy) {
      const isOldDefault = legacy.length === LEGACY_DEFAULT_ORDER.length &&
        legacy.every((id, i) => id === LEGACY_DEFAULT_ORDER[i]);
      if (!isOldDefault) return legacy;
    }
    return DEFAULT_ORDER;
  } catch {
    return DEFAULT_ORDER;
  }
}

function Accordion({
  title,
  icon,
  open,
  onToggle,
  children,
}: {
  title: string;
  icon?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className={`acc${open ? " open" : " collapsed"}`}>
      <button className="acc-head" onClick={onToggle} aria-expanded={open}>
        {icon ? (
          <span className="acc-icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <span className="acc-title">{title}</span>
        <span className="acc-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" {...s}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>
      <div className="acc-body">
        <div className="acc-inner">{children}</div>
      </div>
    </section>
  );
}

export default function Sidebar({
  active,
  onSelect,
  onSettings,
  onRefresh,
  onToggleSidebar,
  onCommand,
  onControl,
  onNewRequest,
  badges,
  online,
  checking,
  model,
  paused,
}: {
  active: Section;
  onSelect: (s: Section) => void;
  onSettings: () => void;
  onRefresh: () => void;
  onToggleSidebar: () => void;
  onCommand: () => void;
  onControl: () => void;
  onNewRequest: () => void;
  badges: Partial<Record<Section, number>>;
  online: boolean;
  checking: boolean;
  model?: string;
  paused?: boolean;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({ memory: false, plugins: false, tachyon: true });
  const [order, setOrder] = useState<string[]>(readOrder);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const toggle = (key: string) => setOpen((o) => ({ ...o, [key]: !o[key] }));

  useEffect(() => {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    } catch {
      /* storage unavailable — keep the in-memory order for this session */
    }
  }, [order]);

  function groupBody(id: string) {
    if (id === "memory") {
      return (
        <nav className="nav">
          <a className={active === "vector-databases" ? "active" : ""} onClick={() => onSelect("vector-databases")}>
            <span className="ic">{Icons.vectors}</span>
            <span className="lbl">Vector Databases</span>
            <span className="soon-tag">preview</span>
          </a>
          <a className={active === "rag" ? "active" : ""} onClick={() => onSelect("rag")}>
            <span className="ic">{Icons.rag}</span>
            <span className="lbl">RAG</span>
            <span className="soon-tag">preview</span>
          </a>
        </nav>
      );
    }
    if (id === "plugins") {
      return (
        <nav className="nav">
          <a className={active === "plugins" ? "active" : ""} onClick={() => onSelect("plugins")}>
            <span className="ic">{Icons.puzzle}</span>
            <span className="lbl">Plugins</span>
            {badges.plugins ? <span className="badge">{badges.plugins}</span> : null}
          </a>
          <a className="soon">
            <span className="ic">{Icons.marketplace}</span>
            <span className="lbl">Marketplace</span>
            <span className="soon-tag">soon</span>
          </a>
        </nav>
      );
    }
    return (
      <nav className="nav">
        <a className={active === "tachyon" ? "active" : ""} onClick={() => onSelect("tachyon")}>
          <span className="ic">{Icons.mesh}</span>
          <span className="lbl">Mesh</span>
        </a>
        <a className={active === "tachyon-ledger" ? "active" : ""} onClick={() => onSelect("tachyon-ledger")}>
          <span className="ic">{Icons.ledger}</span>
          <span className="lbl">Ledger</span>
        </a>
        <a className={active === "tachyon-tasks" ? "active" : ""} onClick={() => onSelect("tachyon-tasks")}>
          <span className="ic">{Icons.tasks}</span>
          <span className="lbl">Tasks</span>
        </a>
        <a className={active === "tachyon-table" ? "active" : ""} onClick={() => onSelect("tachyon-table")}>
          <span className="ic">{Icons.table}</span>
          <span className="lbl">Table</span>
        </a>
        <a className="soon">
          <span className="ic">{Icons.sync}</span>
          <span className="lbl">Sync</span>
          <span className="soon-tag">soon</span>
        </a>
      </nav>
    );
  }

  return (
    <>
      <aside className="side">
      <div className="side-head">
        <span className="side-brand">
          <MotifMark size={30} className="side-logo" />
        </span>
        <span className="side-head-actions">
          <button
            className="side-tune"
            onClick={() => setCustomizerOpen(true)}
            title="Customize sidebar"
            aria-label="Customize sidebar"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" {...s}>
              <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
              <circle cx="16" cy="7" r="2.1" />
              <circle cx="8" cy="17" r="2.1" />
            </svg>
          </button>
          <button
            className="side-collapse"
            onClick={onToggleSidebar}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
        </span>
      </div>

      <button className="side-command" onClick={onCommand} title="Jump to… (⌘K)">
        <span className="ic">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
        </span>
        <span className="lbl">Jump to…</span>
        <span className="keycap side-key">⌘K</span>
      </button>

      <div className="side-scroll">
        <div className="nav side-nav">
          {order.map((id) => {
            const entry = META_BY_ID.get(id);
            if (!entry) return null;
            if (entry.kind === "group") {
              const group = GROUP_BY_ID.get(id);
              if (!group) return null;
              return (
                <Accordion
                  key={id}
                  title={group.label}
                  icon={group.icon}
                  open={!!open[id]}
                  onToggle={() => toggle(id)}
                >
                  {groupBody(id)}
                </Accordion>
              );
            }
            const item = ITEM_BY_ID.get(id);
            if (!item) return null;
            return (
              <a
                key={id}
                className={active === item.id ? "active" : ""}
                onClick={() => onSelect(item.id)}
              >
                <span className="ic">{item.icon}</span>
                <span className="lbl">{item.label}</span>
                {badges[item.id] ? <span className="badge">{badges[item.id]}</span> : null}
              </a>
            );
          })}
          {order.length === 0 ? (
            <div className="acc-empty">No sidebar items. Use Customize to add some.</div>
          ) : null}
        </div>
      </div>

      <div className="side-foot" style={{ display: "grid", gap: 4 }}>
        <div
          className="side-status"
          title={`${online ? (paused ? "Work paused" : "Engine online") : checking ? "Connecting to engine" : "Engine offline"}${model ? ` · ${model}` : ""}`}
        >
          <span className="lbl">{checking ? "connecting…" : online ? (paused ? "work paused" : "engine online") : "engine offline"}</span>
          <span className="side-model mono">{model || "no model"}</span>
        </div>
        <button className="side-settings" onClick={onControl} title="Run control">
          <span className="ic">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />
              <path d="M10 9v6M14 9v6" />
            </svg>
          </span>
          <span className="lbl">Control</span>
        </button>
        <button className="side-settings" onClick={onNewRequest} title="New request (⌘N)">
          <span className="ic">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span className="lbl">New request</span>
          <span className="keycap side-key">⌘N</span>
        </button>
        <button className="side-settings" onClick={onRefresh}>
          <span className="ic">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-2.6-6.4" />
              <path d="M21 4v5h-5" />
            </svg>
          </span>
          <span className="lbl">Refresh</span>
        </button>
        <button className="side-settings" onClick={onSettings}>
          <span className="ic">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.88 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
            </svg>
          </span>
          <span className="lbl">Settings</span>
        </button>
      </div>

      </aside>

      {customizerOpen ? (
        <SidebarSettings
          entries={META}
          order={order}
          defaultOrder={DEFAULT_ORDER}
          onChange={setOrder}
          onClose={() => setCustomizerOpen(false)}
        />
      ) : null}
    </>
  );
}
