import { useEffect, useRef, useState } from "react";
import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import type { Section } from "../lib/types";
import { tabType, type AppTab } from "../lib/tabCatalog";
import NewTabMenu from "./NewTabMenu";
import FileTypeIcon from "./FileTypeIcon";
import Icon from "./Icon";
import ProjectIcon from "./ProjectIcon";

/** Everyone in the Porch, as the bar draws them. */
export interface TabPerson {
  id: string;
  handle: string;
  initials: string;
  hue: number;
  host?: boolean;
  at: number;
}

function since(at: number): string {
  const mins = Math.round((Date.now() - at) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

export default function TabBar({
  tabs,
  activeId,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onSelect,
  onClose,
  onNewTab,
  onCommand,
  people = [],
  side = null,
  collapsed = false,
  onToggleCollapse,
}: {
  tabs: AppTab[];
  activeId: string | null;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNewTab: (section: Section) => void;
  onCommand: () => void;
  people?: TabPerson[];
  /** "left" or "right" turns the strip into a sidebar. */
  side?: "left" | "right" | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);

  /**
   * A face that has just arrived jumps once and settles. Only arrivals count:
   * the first render records who is already in, so opening the app — or
   * reopening the Porch — does not make everyone bounce at once.
   */
  const seenPeople = useRef<Set<string>>(new Set());
  const firstRender = useRef(true);
  const [arrivals, setArrivals] = useState<Set<string>>(new Set());
  const peopleKey = people.map((person) => person.id).join(",");

  useEffect(() => {
    const ids = peopleKey ? peopleKey.split(",") : [];
    if (firstRender.current) {
      firstRender.current = false;
      seenPeople.current = new Set(ids);
      return;
    }
    const added = ids.filter((id) => !seenPeople.current.has(id));
    seenPeople.current = new Set(ids);
    if (!added.length) return;
    setArrivals(new Set(added));
    const done = setTimeout(() => setArrivals(new Set()), 900);
    return () => clearTimeout(done);
  }, [peopleKey]);

  // Many tabs are fine; keep the current one in view when it changes.
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>(".app-tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  return (
    <header className={`tabbar${tabs.length === 0 ? " solo" : ""}`}>
      <div className="tabbar-tabs" role="tablist" aria-label="Open tabs" ref={strip}>
        {tabs.map((tab) => {
          const meta = tabType(tab.section);
          const label = tab.title ?? meta.label;
          const icon = tab.working ? (
            <span className="tab-working" aria-label="working">
              <i />
              <i />
              <i />
            </span>
          ) : tab.projectId ? (
            <ProjectIcon seed={tab.projectId} size={16} />
          ) : tab.section === "surface" && tab.surface?.path ? (
            <FileTypeIcon path={tab.surface.path} />
          ) : (
            meta.icon
          );
          const on = tab.id === activeId;
          return (
            <div
              key={tab.id}
              className={`app-tab${on ? " on" : ""}`}
              role="tab"
              aria-selected={on}
              tabIndex={0}
              title={label}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(tab.id);
                }
              }}
            >
              <span className="app-tab-icon">{icon}</span>
              <span className="app-tab-title">{label}</span>
              <button
                className="app-tab-close"
                aria-label={`Close ${meta.label}`}
                title="Close tab"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(tab.id);
                }}
              >
                <Icon icon={Cancel01Icon} size={12} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="tabbar-newtab">
        <button
          className={`tab-plus${menuOpen ? " on" : ""}`}
          onClick={onToggleMenu}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label="New tab"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="New tab (⌘N)"
        >
          <Icon icon={Add01Icon} size={17} />
        </button>
        {menuOpen ? <NewTabMenu onPick={onNewTab} onClose={onCloseMenu} /> : null}
      </div>

      <span className="tabbar-spacer" />

      {/* Everyone in the Porch, then the one control that used to open a menu. */}
      {people.length ? (
        <div className="tabbar-people" aria-label="In this Porch">
          {people.map((person) => (
            <div className="tab-person" key={person.id}>
              <button
                className={`tab-face${arrivals.has(person.id) ? " just-joined" : ""}`}
                style={{ background: `hsl(${person.hue} 58% 80%)` }}
                aria-label={`@${person.handle}`}
              >
                {person.initials}
              </button>
              <div className="tab-profile" role="tooltip">
                <span className="tab-profile-face" style={{ background: `hsl(${person.hue} 58% 80%)` }}>
                  {person.initials}
                </span>
                <span className="tab-profile-who">
                  <span className="tab-profile-handle">@{person.handle}</span>
                  <span className="tab-profile-meta">
                    {person.host ? "host" : `joined ${since(person.at)}`}
                  </span>
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <button
        className="tabbar-search"
        onClick={onCommand}
        aria-label="Search"
        title="Search (⌘K)"
      >
        <Icon icon={Search01Icon} size={15} />
      </button>

      {side && onToggleCollapse ? (
        <button
          className="tabbar-collapse"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand the tab sidebar" : "Collapse the tab sidebar"}
          title={collapsed ? "Expand tabs" : "Collapse tabs"}
        >
          <Icon
            icon={
              side === "right"
                ? collapsed
                  ? ArrowLeft01Icon
                  : ArrowRight01Icon
                : collapsed
                  ? ArrowRight01Icon
                  : ArrowLeft01Icon
            }
            size={15}
          />
        </button>
      ) : null}
    </header>
  );
}
