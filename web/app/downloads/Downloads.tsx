"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PixelHeartPip from "@/components/PixelHeartPip";
import PlatformIcon from "@/components/PlatformIcon";
import styles from "./downloads.module.css";

const INSTALL = "curl -fsSL https://ptype.app/install | sh";

interface Asset {
  name: string;
  os: string;
  arch: string;
  size: number;
  url: string;
}
interface Release {
  tag: string;
  date: string;
  assets: Asset[];
}
interface Manifest {
  latest: string;
  version: string;
  published: string;
  releases: Release[];
}

const ORDER = ["macOS", "Windows", "Linux"];
const NEEDS: Record<string, string> = {
  macOS: "macOS 12 or newer. Apple silicon or Intel.",
  Windows: "Windows 10 or newer. x64.",
  Linux: "x64 or arm64. Debian, RPM or AppImage.",
};

const FORMAT: Record<string, string> = {
  dmg: "Disk image",
  msi: "MSI installer",
  exe: "Setup",
  deb: "Debian package",
  rpm: "RPM package",
  AppImage: "AppImage",
};

function formatOf(name: string) {
  const ext = name.split(".").pop() ?? "";
  return FORMAT[ext] ?? ext;
}

function byOs(assets: Asset[]) {
  const groups = ORDER.map((os) => ({ os, files: assets.filter((a) => a.os === os) })).filter(
    (g) => g.files.length,
  );
  for (const asset of assets) {
    if (!ORDER.includes(asset.os) && !groups.some((g) => g.os === asset.os)) {
      groups.push({ os: asset.os, files: assets.filter((a) => a.os === asset.os) });
    }
  }
  return groups;
}

function fmtSize(bytes: number) {
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function ThanksModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.thanks} role="dialog" aria-modal="true" aria-labelledby="thanks-title">
        <h2 className={styles.thanksTitle} id="thanks-title">
          Thanks!
        </h2>

        <PixelHeartPip className={styles.thanksArt} />

        <p className={styles.thanksNote}>Your download has started. Thank you for using Typecode.</p>

        <button ref={closeRef} className={styles.thanksClose} type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export default function Downloads() {
  const [release, setRelease] = useState<Release | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    // The manifest is produced by the release job and served next to the site.
    // A local preview has no copy, so it reads the published one instead.
    const here = window.location.hostname;
    const local = here === "localhost" || here === "127.0.0.1";
    const sources = local
      ? ["https://ptype.app/downloads/manifest.json"]
      : ["/downloads/manifest.json", "https://ptype.app/downloads/manifest.json"];

    (async () => {
      for (const url of sources) {
        try {
          const res = await fetch(url, { cache: "no-store" });
          if (!res.ok) continue;
          const data = (await res.json()) as Manifest;
          const latest = data.releases.find((r) => r.tag === data.latest) ?? data.releases[0];
          if (latest) {
            setRelease(latest);
            return;
          }
        } catch {
          // try the next source
        }
      }
      setFailed(true);
    })();
  }, []);

  const closeThanks = useCallback(() => setThanks(false), []);

  function copy() {
    void navigator.clipboard?.writeText(INSTALL);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  const platforms = release ? byOs(release.assets) : [];

  return (
    <>
      <section className={styles.install}>
        <div className={styles.installHead}>
          <p className={styles.label}>Fast install on macOS</p>
          <p className={styles.installNote}>
            Installs the latest build into Applications and clears the macOS warning.
          </p>
        </div>

        <div className={styles.row}>
          <code className={styles.code}>{INSTALL}</code>
          <button className={styles.copy} onClick={copy} type="button">
            {copied ? "copied" : "copy"}
          </button>
        </div>

        <p className={styles.note}>
          On Homebrew, <code className={styles.inline}>brew install --cask ptype</code>. Windows and
          Linux use the builds below.
        </p>
      </section>

      <section className={styles.release}>
        <div className={styles.releaseHead}>
          <div>
            <h2 className={styles.releaseTitle}>Latest build</h2>
            {release ? (
              <p className={styles.version}>
                {release.tag}
                <span className={styles.date}>{fmtDate(release.date)}</span>
              </p>
            ) : null}
          </div>
          <a className={styles.manifest} href="/downloads/manifest.json">
            manifest
          </a>
        </div>

        {failed ? (
          <p className={styles.state}>
            The release manifest could not be read here. The macOS installer above is the supported
            path, and the manifest file is still linked.
          </p>
        ) : !release ? (
          <p className={styles.state}>Reading the release manifest.</p>
        ) : (
          <div className={styles.platformGrid}>
            {platforms.map(({ os, files }) => (
              <article className={styles.platform} key={os}>
                <div className={styles.platformTop}>
                  <PlatformIcon os={os} size={30} className={styles.platformIcon} />
                  <h3 className={styles.os}>{os}</h3>
                </div>

                <p className={styles.requirement}>{NEEDS[os] ?? "Pick the build that matches this machine."}</p>

                <div className={styles.downloads}>
                  {files.map((file) => (
                    <a
                      key={file.name}
                      className={styles.download}
                      href={file.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setThanks(true)}
                    >
                      <span className={styles.fileName}>{formatOf(file.name)}</span>
                      <span className={styles.fileMeta}>
                        {file.arch} · {fmtSize(file.size)}
                      </span>
                      <span className={styles.fileArrow} aria-hidden="true">↓</span>
                    </a>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <ThanksModal open={thanks} onClose={closeThanks} />
    </>
  );
}
