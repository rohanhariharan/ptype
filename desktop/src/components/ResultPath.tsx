import { useEffect, useState, type MouseEvent } from "react";
import { Folder01Icon, FolderOpenIcon } from "@hugeicons/core-free-icons";
import { api } from "../lib/api";
import type { PathInfo } from "../lib/types";
import Icon from "./Icon";

function shortPath(path: string): string {
  const home = path.match(/^\/Users\/[^/]+/);
  return home ? path.replace(home[0], "~") : path;
}

function extOf(name: string): string {
  const ext = name.includes(".") ? name.split(".").pop() ?? "" : "";
  return ext.length > 0 && ext.length <= 5 ? ext.toUpperCase() : "FILE";
}

function FinderIcon() {
  return <Icon icon={FolderOpenIcon} size={16} />;
}

function FolderGlyph() {
  return <Icon icon={Folder01Icon} size={20} />;
}

/** The destination named by a request. Files get a little fanned paper stack;
 *  folders get a folder. Every form also carries the real path and a Finder
 *  button, so the person can always reveal the result. */
export default function ResultPath({
  path,
  compact = false,
  onOpen,
}: {
  path?: string | null;
  compact?: boolean;
  /** Open inside Typecode. Falls back to the OS when not provided. */
  onOpen?: (path: string) => void;
}) {
  const [info, setInfo] = useState<PathInfo | null>(null);

  useEffect(() => {
    let live = true;
    setInfo(null);
    if (!path?.trim()) return;
    void api
      .pathInfo(path)
      .then((next) => {
        if (live) setInfo(next);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [path]);

  if (!path?.trim()) {
    return <div className="result-path missing"><span className="result-missing">No result path set</span></div>;
  }

  const name = info?.name ?? path.replace(/\/+$/, "").split("/").pop() ?? path;
  const kind = info?.kind ?? (name.includes(".") ? "file" : "folder");
  const shown = shortPath(info?.path ?? path);
  const missing = info ? !info.exists : false;

  function reveal(e: MouseEvent) {
    e.stopPropagation();
    void api.revealPath(path!).catch(() => {});
  }

  function open() {
    if (onOpen) onOpen(path!);
    else void api.openPath(path!).catch(() => {});
  }

  return (
    <div className={`result-path${compact ? " compact" : ""}${missing ? " missing" : ""}`}>
      {kind === "folder" ? (
        <button className="result-folder" onClick={open} title={`Open ${name}`} aria-label={`Open ${name}`}>
          <FolderGlyph />
        </button>
      ) : (
        <button className="result-fan" onClick={open} title={`Open ${name}`} aria-label={`Open ${name}`}>
          <span className="result-sheet back2" />
          <span className="result-sheet back1" />
          <span className="result-sheet front">
            <span className="result-ext">{extOf(name)}</span>
          </span>
        </button>
      )}
      <div className="result-info">
        <div className="result-name">{name}</div>
        <div className="result-pathline">
          <span className="mono" title={info?.path ?? path}>{shown}</span>
          <button className="result-finder" onClick={reveal} title="Reveal in Finder" aria-label="Reveal in Finder">
            <FinderIcon />
          </button>
        </div>
        {missing ? <span className="result-missing">not created yet</span> : null}
      </div>
    </div>
  );
}
