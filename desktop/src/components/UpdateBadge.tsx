import { useEffect, useRef, useState } from "react";
import { Download01Icon } from "@hugeicons/core-free-icons";
import Icon from "./Icon";
import { isTauri } from "../lib/workbench";

/** A quiet floating button that only exists when there is something to
 *  install. It checks on launch, then every few hours, and restarts the app
 *  once the new release is in place. */
export default function UpdateBadge() {
  const [version, setVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const updater = useRef<{ downloadAndInstall: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;

    const run = async () => {
      try {
        const { check } = await import("@tauri-apps/plugin-updater");
        const found = await check();
        if (!alive || !found) return;
        updater.current = found;
        setVersion(found.version);
      } catch {
        /* offline, or the release has not published latest.json yet */
      }
    };

    void run();
    const timer = window.setInterval(run, 4 * 60 * 60 * 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!version) return null;

  const tip =
    note ??
    `There's a new release available (${version}) - Typecode will restart when the new release is done downloading.`;

  async function install() {
    if (busy || !updater.current) return;
    setBusy(true);
    setNote("Downloading the new release…");
    try {
      await updater.current.downloadAndInstall();
      setNote("Restarting Typecode…");
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch {
      setBusy(false);
      setNote("The update did not install. Quit and open Typecode again.");
    }
  }

  return (
    <button
      type="button"
      className={`update-badge${busy ? " busy" : ""}`}
      aria-label={tip}
      data-tip={tip}
      onClick={() => void install()}
    >
      <Icon icon={Download01Icon} size={16} />
    </button>
  );
}
