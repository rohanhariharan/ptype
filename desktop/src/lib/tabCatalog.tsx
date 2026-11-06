import type { ReactNode } from "react";
import type { Section, SurfaceRequest } from "./types";

/** Everything that can live in an app tab. The order here is the order of the
 *  new-tab menu: work first, then the system surfaces, then the mesh tools. */
export interface TabType {
  section: Section;
  label: string;
  group: string;
  icon: ReactNode;
  /** Opened by the agent, not offered in the new-tab menu. */
  hidden?: boolean;
}

export interface AppTab {
  id: string;
  section: Section;
  /** Requests opened from a project keep that project in view. */
  focusProject?: string | null;
  /** A prompt handed to a Talk tab from another surface. */
  draft?: string;
  /** Send the handed-over draft immediately (start-page prompt). */
  autoSend?: boolean;
  /** The surface the agent opened in this tab. */
  surface?: SurfaceRequest;
  /** A per-tab label override (the surface's own name). */
  title?: string;
}

const s = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...s}>
    {children}
  </svg>
);

const icons = {
  overview: icon(
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </>,
  ),
  talk: icon(<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12Z" />),
  requests: icon(
    <>
      <path d="M9 11l3 3 8-8" />
      <path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" />
    </>,
  ),
  surface: icon(
    <>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
      <path d="M3 11h18" />
    </>,
  ),
  pips: icon(
    <>
      <path d="M12 3s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3.6 2.6-5.1C10.2 7.4 12 5.6 12 3Z" />
      <path d="M12 14.5a2.2 2.2 0 0 1-2.2-2.2c0-.9.5-1.6 1.2-2.2.5.6 1 .8 1.3 1.3.2.3.2.6.2.9" />
    </>,
  ),
  providers: icon(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
    </>,
  ),
  mcps: icon(
    <>
      <rect x="3" y="4" width="18" height="7" rx="2" />
      <rect x="3" y="13" width="18" height="7" rx="2" />
      <path d="M7 7.5h.01M7 16.5h.01" />
    </>,
  ),
  filesystems: icon(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />),
  background: icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5v7l5-3.5Z" />
    </>,
  ),
  plugins: icon(
    <path d="M19.4 7.9a1 1 0 0 0 .3.9l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.6 1.6a1 1 0 0 1-.9.3c-.5-.1-.8-.5-1-.9a2.5 2.5 0 1 0-3.2 3.2c.4.2.8.5.9 1a1 1 0 0 1-.3.9l-1.6 1.6a2.4 2.4 0 0 1-3.4 0l-1.6-1.6a1 1 0 0 0-.9-.3c-.5.1-.8.5-1 1a2.5 2.5 0 1 1-3.2-3.2c.4-.2.8-.5.9-1a1 1 0 0 0-.3-.9L2.7 13.8a2.4 2.4 0 0 1 0-3.4l1.6-1.6a1 1 0 0 1 .9-.3c.5.1.8.5 1 1a2.5 2.5 0 1 0 3.2-3.2c-.4-.2-.8-.5-.9-1a1 1 0 0 1 .3-.9l1.6-1.6a2.4 2.4 0 0 1 3.4 0l1.6 1.6a1 1 0 0 0 .9.3c.5-.1.8-.5 1-1a2.5 2.5 0 1 1 3.2 3.2c-.4.2-.8.5-.9 1Z" />,
  ),
  vectors: icon(
    <>
      <path d="M5 19 19 5" />
      <path d="M13 5h6v6" />
    </>,
  ),
  rag: icon(
    <>
      <ellipse cx="12" cy="5.5" rx="7" ry="3" />
      <path d="M5 5.5v13c0 1.66 3.13 3 7 3s7-1.34 7-3v-13" />
      <path d="M5 12c0 1.66 3.13 3 7 3s7-1.34 7-3" />
    </>,
  ),
  search: icon(
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>,
  ),
  mesh: icon(
    <>
      <circle cx="12" cy="5" r="2.1" />
      <circle cx="5" cy="17" r="2.1" />
      <circle cx="19" cy="17" r="2.1" />
      <path d="M10.5 6.8 6.5 15.2M13.5 6.8l4 8.4M7 17h10" />
    </>,
  ),
  ledger: icon(
    <>
      <path d="M5 4h14v16H5z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>,
  ),
  tasks: icon(
    <>
      <path d="M4 6l1.6 1.6L9 4.2" />
      <path d="M4 12l1.6 1.6L9 10.2" />
      <path d="M4 18l1.6 1.6L9 16.2" />
      <path d="M11 6h9M11 12h9M11 18h9" />
    </>,
  ),
  table: icon(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9.5h18M3 15h18M9 4v16M15 4v16" />
    </>,
  ),
  sync: icon(
    <>
      <path d="M4 12a8 8 0 0 1 13.7-5.7L20 8" />
      <path d="M20 4v4h-4" />
      <path d="M20 12a8 8 0 0 1-13.7 5.7L4 16" />
      <path d="M4 20v-4h4" />
    </>,
  ),
};

export const TAB_TYPES: TabType[] = [
  { section: "overview", label: "Overview", group: "work", icon: icons.overview },
  { section: "talk", label: "Talk", group: "work", icon: icons.talk },
  { section: "requests", label: "Requests", group: "work", icon: icons.requests },
  { section: "surface", label: "Preview", group: "work", icon: icons.surface, hidden: true },
  { section: "pips", label: "Pips", group: "work", icon: icons.pips },
  { section: "mcps", label: "MCPs", group: "system", icon: icons.mcps },
  { section: "background", label: "Background", group: "system", icon: icons.background },
  { section: "rag", label: "Search", group: "system", icon: icons.search },
  { section: "plugins", label: "Plugins", group: "system", icon: icons.plugins },
  { section: "tachyon", label: "Tachyon", group: "tachyon", icon: icons.mesh },
];

const BY_SECTION = new Map<Section, TabType>(TAB_TYPES.map((tab) => [tab.section, tab]));

export function tabType(section: Section): TabType {
  return BY_SECTION.get(section) ?? TAB_TYPES[0];
}

export const TAB_GROUPS = [
  { id: "work", label: "work" },
  { id: "system", label: "system" },
  { id: "tachyon", label: "tachyon" },
];
