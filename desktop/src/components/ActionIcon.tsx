import type { CSSProperties } from "react";

/** One small line icon per action, drawn as a mask so the same grey gradient
 *  sweep that runs through the label also runs through the icon. */
type IconKey =
  | "folderPlus"
  | "plusSquare"
  | "listChecks"
  | "play"
  | "newspaper"
  | "search"
  | "folderOpen"
  | "fileText"
  | "filePen"
  | "terminal"
  | "bookmark"
  | "bookmarkPlus"
  | "trash"
  | "folder"
  | "folders"
  | "users"
  | "at"
  | "plug"
  | "dot";

const PATHS: Record<IconKey, string[]> = {
  folderPlus: [
    "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
    "M12 10v6",
    "M9 13h6",
  ],
  plusSquare: [
    "M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
    "M12 8v8",
    "M8 12h8",
  ],
  listChecks: ["M3 6l1 1 2-2", "M3 12l1 1 2-2", "M3 18l1 1 2-2", "M9 6h12", "M9 12h12", "M9 18h12"],
  play: ["M8 5v14l11-7z"],
  newspaper: [
    "M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0V6",
    "M10 6h8v4h-8z",
    "M18 14h-8",
    "M15 18h-5",
  ],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z", "m20 20-4.3-4.3"],
  folderOpen: [
    "M6 14l1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
  ],
  fileText: [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6",
    "M16 13H8",
    "M16 17H8",
    "M10 9H8",
  ],
  filePen: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"],
  terminal: ["m4 17 6-6-6-6", "M12 19h8"],
  bookmark: ["m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"],
  bookmarkPlus: [
    "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z",
    "M12 7v6",
    "M9 10h6",
  ],
  trash: [
    "M3 6h18",
    "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",
    "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
    "M10 11v6",
    "M14 11v6",
  ],
  folder: [
    "M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
  ],
  folders: [
    "M20 17a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.9a2 2 0 0 1-1.69-.9l-.81-1.2A2 2 0 0 0 11.9 4H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2Z",
    "M2 8v11a2 2 0 0 0 2 2h14",
  ],
  users: [
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    "M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2",
    "M16 3.1a4 4 0 0 1 0 7.8",
    "M22 21v-2a4 4 0 0 0-3-3.87",
  ],
  at: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"],
  plug: ["M12 22v-5", "M9 8V2", "M15 8V2", "M18 8v3a6 6 0 0 1-12 0V8Z"],
  dot: ["M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"],
};

const BY_TOOL: Record<string, IconKey> = {
  create_project: "folderPlus",
  seed: "folderPlus",
  create_request: "plusSquare",
  plan: "listChecks",
  run_task: "play",
  run: "terminal",
  digest: "newspaper",
  search_workspace: "search",
  web_search: "search",
  academic_search: "search",
  research_write: "filePen",
  list_dir: "folderOpen",
  read_file: "fileText",
  write_file: "filePen",
  memory_create: "bookmarkPlus",
  memory_read: "bookmark",
  memory_write: "filePen",
  memory_delete: "trash",
  show_project: "folder",
  show_projects: "folders",
  depute: "users",
  mention: "at",
};

function maskFor(key: IconKey): string {
  const paths = PATHS[key].map((d) => `<path d="${d}"/>`).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" ` +
    `stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export default function ActionIcon({ tool }: { tool?: string }) {
  const key: IconKey = tool?.startsWith("mcp__") ? "plug" : BY_TOOL[tool ?? ""] ?? "dot";
  return (
    <span
      className="action-icon"
      style={{ "--icon": maskFor(key) } as CSSProperties}
      aria-hidden="true"
    />
  );
}
