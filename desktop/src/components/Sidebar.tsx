import { useEffect, useState, type ReactNode } from "react";
import type { IconSvgElement } from "@hugeicons/react";
import {
  Add01Icon,
  Brain01Icon,
  BubbleChatIcon,
  CheckListIcon,
  ChevronDownIcon,
  CpuIcon,
  DashboardSquare01Icon,
  Database01Icon,
  DatabaseSearchIcon,
  FlowConnectionIcon,
  Folder01Icon,
  Layers01Icon,
  NetworkIcon,
  Notebook01Icon,
  PlayCircleIcon,
  Plug01Icon,
  Refresh01Icon,
  Search01Icon,
  ServerStack01Icon,
  Settings01Icon,
  Shield01Icon,
  SidebarLeft01Icon,
  SlidersHorizontalIcon,
  TableCellsMergeIcon,
  TaskDone01Icon,
} from "@hugeicons/core-free-icons";
import type { Section } from "../lib/types";
import Icon from "./Icon";
import PixelMark from "./PixelMark";
import SidebarSettings, { type SidebarEntryMeta } from "./SidebarSettings";

interface NavItem {
  id: Section;
  label: string;
  icon: ReactNode;
}

function ui(icon: IconSvgElement, size = 18) {
  return <Icon icon={icon} size={size} />;
}

const Icons = {
  overview: ui(DashboardSquare01Icon),
  talk: ui(BubbleChatIcon),
  requests: ui(CheckListIcon),
  mcps: ui(ServerStack01Icon),
  connectors: ui(Plug01Icon),
  providers: ui(CpuIcon),
  filesystems: ui(Folder01Icon),
  background: ui(PlayCircleIcon),
  skills: ui(Layers01Icon),
  memory: ui(Brain01Icon),
  tachyon: ui(NetworkIcon),
  vectors: ui(Database01Icon),
  rag: ui(DatabaseSearchIcon),
  mesh: ui(FlowConnectionIcon),
  ledger: ui(Notebook01Icon),
  tasks: ui(TaskDone01Icon),
  table: ui(TableCellsMergeIcon),
  sync: ui(Refresh01Icon),
  tune: ui(SlidersHorizontalIcon, 17),
  collapse: ui(SidebarLeft01Icon),
  search: ui(Search01Icon, 17),
  control: ui(Shield01Icon),
  add: ui(Add01Icon),
  refresh: ui(Refresh01Icon),
  settings: ui(Settings01Icon),
  chevron: ui(ChevronDownIcon, 16),
};

const ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: Icons.overview },
  { id: "talk", label: "Talk", icon: Icons.talk },
  { id: "requests", label: "Requests", icon: Icons.requests },
  { id: "mcps", label: "MCPs", icon: Icons.mcps },
  { id: "connectors", label: "Connectors", icon: Icons.connectors },
  { id: "providers", label: "Providers", icon: Icons.providers },
  { id: "filesystems", label: "Filesystems", icon: Icons.filesystems },
  { id: "background", label: "Background", icon: Icons.background },
  { id: "skills", label: "Skills", icon: Icons.skills },
];

const GROUPS = [
  { id: "memory", label: "memory", icon: Icons.memory },
  { id: "tachyon", label: "tachyon", icon: Icons.tachyon },
];

const ITEM_BY_ID = new Map<string, NavItem>(ITEMS.map((item) => [item.id, item]));
const GROUP_BY_ID = new Map<string, (typeof GROUPS)[number]>(GROUPS.map((group) => [group.id, group]));
const META: SidebarEntryMeta[] = [
  ...ITEMS.map((item) => ({ id: item.id, label: item.label, kind: "section" as const })),
  ...GROUPS.map((group) => ({ id: group.id, label: group.label, kind: "group" as const })),
];
const META_BY_ID = new Map(META.map((entry) => [entry.id, entry]));
const DEFAULT_ORDER = ["overview", "talk", "requests"];
const LEGACY_DEFAULT_ORDER = [
  "overview", "talk", "requests", "mcps", "providers", "filesystems",
  "background", "memory", "tachyon",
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
          {Icons.chevron}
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
  const [open, setOpen] = useState<Record<string, boolean>>({ memory: false, tachyon: true });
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
          </a>
          <a className={active === "rag" ? "active" : ""} onClick={() => onSelect("rag")}>
            <span className="ic">{Icons.rag}</span>
            <span className="lbl">RAG</span>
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
        </a>
      </nav>
    );
  }

  return (
    <>
      <aside className="side">
      <div className="side-head">
        <span className="side-brand">
          <PixelMark className="side-logo" />
        </span>
        <span className="side-head-actions">
          <button
            className="side-tune"
            onClick={() => setCustomizerOpen(true)}
            title="Customize sidebar"
            aria-label="Customize sidebar"
          >
            {Icons.tune}
          </button>
          <button
            className="side-collapse"
            onClick={onToggleSidebar}
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
          >
            {Icons.collapse}
          </button>
        </span>
      </div>

      <button className="side-command" onClick={onCommand} title="Jump to… (⌘K)">
        <span className="ic">
          {Icons.search}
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
          title={`${online ? (paused ? "Work paused" : "Engine online") : checking ? "Connecting to engine" : "Engine offline"}${model ? ` / ${model}` : ""}`}
        >
          <span className="lbl">{checking ? "connecting…" : online ? (paused ? "work paused" : "engine online") : "engine offline"}</span>
          <span className="side-model mono">{model || "no model"}</span>
        </div>
        <button className="side-settings" onClick={onControl} title="Run control">
          <span className="ic">
            {Icons.control}
          </span>
          <span className="lbl">Control</span>
        </button>
        <button className="side-settings" onClick={onNewRequest} title="New request (⌘N)">
          <span className="ic">
            {Icons.add}
          </span>
          <span className="lbl">New request</span>
          <span className="keycap side-key">⌘N</span>
        </button>
        <button className="side-settings" onClick={onRefresh}>
          <span className="ic">
            {Icons.refresh}
          </span>
          <span className="lbl">Refresh</span>
        </button>
        <button className="side-settings" onClick={onSettings}>
          <span className="ic">
            {Icons.settings}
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
