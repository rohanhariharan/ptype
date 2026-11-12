import { useEffect, useRef, useState } from "react";
import { Add01Icon, Cancel01Icon, Search01Icon, Settings01Icon } from "@hugeicons/core-free-icons";
import type { Section } from "../lib/types";
import { tabType, type AppTab } from "../lib/tabCatalog";
import NewTabMenu from "./NewTabMenu";
import FileTypeIcon from "./FileTypeIcon";
import Icon from "./Icon";
import ProjectIcon from "./ProjectIcon";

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
  onSettings,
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
  onSettings: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionsOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) setActionsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActionsOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [actionsOpen]);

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

      <div className="tabbar-actions" ref={actionsRef}>
        <button
          className={`tabbar-more${actionsOpen ? " on" : ""}`}
          onClick={() => setActionsOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={actionsOpen}
          aria-label="Menu"
          title="Menu"
        >
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
        {actionsOpen ? (
          <div className="tabbar-menu" role="menu">
            <button
              role="menuitem"
              onClick={() => {
                setActionsOpen(false);
                onSettings();
              }}
            >
              <Icon icon={Settings01Icon} size={14} />
              <span>Settings</span>
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setActionsOpen(false);
                onCommand();
              }}
            >
              <Icon icon={Search01Icon} size={14} />
              <span>Search</span>
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
