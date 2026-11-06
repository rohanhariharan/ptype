import { useEffect, useRef } from "react";
import type { Section } from "../lib/types";
import { tabType, type AppTab } from "../lib/tabCatalog";
import NewTabMenu from "./NewTabMenu";
import TypecodeMark from "./TypecodeMark";

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export default function TabBar({
  tabs,
  activeId,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onSelect,
  onClose,
  onNewTab,
  onHome,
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
  onHome: () => void;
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
      <button className="tabbar-brand" onClick={onHome} title="Overview" aria-label="Open Overview">
        <TypecodeMark className="tabbar-mark" plate={false} />
      </button>

      <div className="tabbar-tabs" role="tablist" aria-label="Open tabs" ref={strip}>
        {tabs.map((tab) => {
          const meta = tabType(tab.section);
          const label = tab.title ?? meta.label;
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
              <span className="app-tab-icon">{meta.icon}</span>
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
                <svg viewBox="0 0 24 24" width="12" height="12" {...line}>
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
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
          <svg viewBox="0 0 24 24" width="17" height="17" {...line}>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        {menuOpen ? <NewTabMenu onPick={onNewTab} onClose={onCloseMenu} /> : null}
      </div>

      <div className="tabbar-actions">
        <button className="tabbar-action" onClick={onCommand} title="Jump to… (⌘K)" aria-label="Jump to or run a command">
          <svg viewBox="0 0 24 24" width="16" height="16" {...line}>
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
        </button>
        <button
          className="tabbar-action"
          onClick={onControl}
          title={`Run control${!online ? " — engine offline" : paused ? " — paused" : ""}`}
          aria-label="Run control"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" {...line}>
            <path d="M3 12h4l2.5-6 5 12 2.5-6H21" />
          </svg>
        </button>
        <button className="tabbar-action" onClick={onSettings} title="Settings" aria-label="Settings">
          <svg viewBox="0 0 24 24" width="16" height="16" {...line}>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
          </svg>
        </button>
      </div>
    </header>
  );
}
