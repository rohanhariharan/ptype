import { invoke } from "@tauri-apps/api/core";

export interface WbEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: number;
}

export interface WbListing {
  path: string;
  entries: WbEntry[];
}

export interface WbFile {
  path: string;
  text: string;
  size: number;
  modified: number;
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const workbench = {
  root: () => invoke<string>("workbench_root"),

  list: (path: string) => invoke<WbListing>("workbench_list", { path }),

  search: (path: string, query: string) =>
    invoke<WbEntry[]>("workbench_search", { path, query }),

  read: (path: string) => invoke<WbFile>("workbench_read", { path }),

  write: (path: string, text: string) => invoke<WbFile>("workbench_write", { path, text }),

  /** Native folder picker. Returns null when the person cancels. */
  async pickFolder(defaultPath: string): Promise<string | null> {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({
      directory: true,
      multiple: false,
      title: "Open a folder",
      defaultPath,
    });
    return typeof picked === "string" ? picked : null;
  },
};
