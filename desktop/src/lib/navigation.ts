import type { Section } from "./types";

export interface NavCommand {
  id: Section;
  label: string;
  group: "Go" | "Workspace" | "Tachyon";
  keywords?: string;
}

/** The console's sections, in the order the command palette should show them.
 *  Kept separate from the sidebar's icon map so the palette can stay searchable
 *  without duplicating JSX. */
export const NAV_COMMANDS: NavCommand[] = [
  { id: "overview", label: "Overview", group: "Go", keywords: "home dashboard pattern" },
  { id: "talk", label: "Talk", group: "Go", keywords: "pip chat ask" },
  { id: "requests", label: "Requests", group: "Go", keywords: "tasks inbox work run" },
  { id: "mcps", label: "MCPs", group: "Go", keywords: "servers tools memory" },
  { id: "connectors", label: "Connectors", group: "Go", keywords: "slack discord webhook notifications" },
  { id: "background", label: "Background", group: "Go", keywords: "jobs queue" },
  { id: "rag", label: "Search", group: "Workspace", keywords: "rag search workspace files citations" },
  { id: "skills", label: "Skills", group: "Workspace", keywords: "instructions frontend backend" },
  { id: "tachyon", label: "Mesh", group: "Tachyon", keywords: "agents network launch" },
];
