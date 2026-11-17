import type { ReactNode } from "react";
import {
  BrowserIcon,
  BubbleChatIcon,
  Globe02Icon,
  CheckListIcon,
  DashboardSquare01Icon,
  Layers01Icon,
  NetworkIcon,
  PlayCircleIcon,
  Plug01Icon,
  Search01Icon,
  Task01Icon,
  ServerStack01Icon,
  Settings01Icon,
} from "@hugeicons/core-free-icons";
import type { Section, SurfaceRequest } from "./types";
import Icon from "../components/Icon";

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
  /** Bind a Talk tab to one project. */
  projectId?: string;
  /** A prompt handed to a Talk tab from another surface. */
  draft?: string;
  /** Send the handed-over draft immediately (start-page prompt). */
  autoSend?: boolean;
  /** The surface the agent opened in this tab. */
  surface?: SurfaceRequest;
  /** A turn is running in this tab. */
  working?: boolean;
  /** A per-tab label override (the surface's own name). */
  title?: string;
}

const icons = {
  overview: <Icon icon={DashboardSquare01Icon} size={16} />,
  talk: <Icon icon={BubbleChatIcon} size={16} />,
  requests: <Icon icon={CheckListIcon} size={16} />,
  todo: <Icon icon={Task01Icon} size={16} />,
  surface: <Icon icon={BrowserIcon} size={16} />,
  mcps: <Icon icon={ServerStack01Icon} size={16} />,
  connectors: <Icon icon={Plug01Icon} size={16} />,
  background: <Icon icon={PlayCircleIcon} size={16} />,
  search: <Icon icon={Search01Icon} size={16} />,
  skills: <Icon icon={Layers01Icon} size={16} />,
  mesh: <Icon icon={NetworkIcon} size={16} />,
  settings: <Icon icon={Settings01Icon} size={16} />,
  online: <Icon icon={Globe02Icon} size={16} />,
};

export const TAB_TYPES: TabType[] = [
  { section: "talk", label: "Talk", group: "work", icon: icons.talk },
  { section: "todo", label: "Todo", group: "work", icon: icons.todo },
  { section: "surface", label: "Preview", group: "work", icon: icons.surface, hidden: true },
  { section: "mcps", label: "MCPs", group: "system", icon: icons.mcps },
  { section: "connectors", label: "Connectors", group: "system", icon: icons.connectors },
  { section: "background", label: "Background", group: "system", icon: icons.background },
  { section: "rag", label: "Search", group: "system", icon: icons.search },
  { section: "skills", label: "Skills", group: "system", icon: icons.skills },
  { section: "tachyon", label: "Tachyon", group: "tachyon", icon: icons.mesh },
  { section: "online", label: "Online", group: "system", icon: icons.online },
  // Settings is a tab like any other, opened from the app menu or the tab menu.
  { section: "settings", label: "Settings", group: "system", icon: icons.settings, hidden: true },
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
