import { useEffect, useState, type MouseEvent } from "react";
import { api } from "../lib/api";
import type { PathInfo } from "../lib/types";

function shortPath(path: string): string {
  const home = path.match(/^\/Users\/[^/]+/);
  return home ? path.replace(home[0], "~") : path;
}

function extOf(name: string): string {
  const ext = name.includes(".") ? name.split(".").pop() ?? "" : "";
  return ext.length > 0 && ext.length <= 5 ? ext.toUpperCase() : "FILE";
}

/** Font Awesome solid folder-open (f07c) for revealing the result in Finder.
 *  Inlined from the official icon rather than shipping the whole library. */
function FinderIcon() {
  return (
    <svg viewBox="0 0 576 512" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path d="M56 225.6L32.4 296.2 32.4 96c0-35.3 28.7-64 64-64l138.7 0c13.8 0 27.3 4.5 38.4 12.8l38.4 28.8c5.5 4.2 12.3 6.4 19.2 6.4l117.3 0c35.3 0 64 28.7 64 64l0 16-365.4 0c-41.3 0-78 26.4-91.1 65.6zM477.8 448L99 448c-32.8 0-55.9-32.1-45.5-63.2l48-144C108 221.2 126.4 208 147 208l378.8 0c32.8 0 55.9 32.1 45.5 63.2l-48 144c-6.5 19.6-24.9 32.8-45.5 32.8z" />
    </svg>
  );
}

/** Font Awesome solid folder (f07b), kept inline so the whole icon library
 *  doesn't ship for one glyph. */
function FolderGlyph() {
  return (
    <svg viewBox="0 0 512 512" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path d="M64 448l384 0c35.3 0 64-28.7 64-64l0-240c0-35.3-28.7-64-64-64L298.7 80c-6.9 0-13.7-2.2-19.2-6.4L241.1 44.8C230 36.5 216.5 32 202.7 32L64 32C28.7 32 0 60.7 0 96L0 384c0 35.3 28.7 64 64 64z" />
    </svg>
  );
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
