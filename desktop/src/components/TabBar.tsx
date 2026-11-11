import { useEffect, useRef } from "react";
import { Add01Icon, Cancel01Icon, Pulse01Icon, Search01Icon, Settings01Icon } from "@hugeicons/core-free-icons";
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
  onControl,
  onSettings,
  online,
  paused,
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
  onControl: () => void;
  onSettings: () => void;
  online: boolean;
  paused: boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);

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
          const icon = tab.projectId ? (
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

      <div className="tabbar-actions">
        <button className="tabbar-action" onClick={onCommand} title="Jump to… (⌘K)" aria-label="Jump to or run a command">
          <Icon icon={Search01Icon} size={16} />
        </button>
        <button
          className="tabbar-action"
          onClick={onControl}
          title={`Run control${!online ? " — engine offline" : paused ? " — paused" : ""}`}
          aria-label="Run control"
        >
          <Icon icon={Pulse01Icon} size={16} />
        </button>
        <button className="tabbar-action" onClick={onSettings} title="Settings" aria-label="Settings">
          <Icon icon={Settings01Icon} size={16} />
        </button>
      </div>
    </header>
  );
}
