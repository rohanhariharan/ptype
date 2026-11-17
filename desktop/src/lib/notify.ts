/**
 * Desktop notifications, through the Tauri plugin when the app is packaged.
 * In a browser tab there is no notification surface, so everything here is a
 * quiet no-op rather than a thrown error.
 */

import { isTauri } from "./workbench";

const KEY = "typecode.notify";

export function desktopNotificationsOn(): boolean {
  return localStorage.getItem(KEY) !== "off";
}

export function setDesktopNotifications(on: boolean): void {
  localStorage.setItem(KEY, on ? "on" : "off");
  if (on) void askPermission();
  window.dispatchEvent(new Event("typecode:notify"));
}

async function plugin() {
  if (!isTauri()) return null;
  try {
    return await import("@tauri-apps/plugin-notification");
  } catch {
    return null;
  }
}

/** Ask once, when the person turns notifications on. */
export async function askPermission(): Promise<boolean> {
  const mod = await plugin();
  if (!mod) return false;
  try {
    if (await mod.isPermissionGranted()) return true;
    return (await mod.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/**
 * Show a notification. Only fires when Typecode is not the front window — the
 * person can see the answer already if they are looking at it.
 */
export async function notify(title: string, body: string): Promise<void> {
  if (!desktopNotificationsOn()) return;
  if (typeof document !== "undefined" && document.hasFocus()) return;
  const mod = await plugin();
  if (!mod) return;
  try {
    if (!(await mod.isPermissionGranted())) return;
    mod.sendNotification({ title, body: body.slice(0, 180) });
  } catch {
    /* a notification is never worth breaking a turn over */
  }
}
