"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PixelHeartPip from "@/components/PixelHeartPip";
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

function group(assets: Asset[]) {
  const groups: { key: string; os: string; arch: string; files: Asset[] }[] = [];
  for (const asset of assets) {
    const key = `${asset.os}/${asset.arch}`;
    const found = groups.find((g) => g.key === key);
    if (found) found.files.push(asset);
    else groups.push({ key, os: asset.os, arch: asset.arch, files: [asset] });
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
      <div
        className={styles.thanks}
        role="dialog"
        aria-modal="true"
        aria-labelledby="thanks-title"
      >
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

  return (
    <>
      <section className={styles.install}>
        <p className={styles.label}>One line, macOS</p>

        <div className={styles.row}>
          <code className={styles.code}>{INSTALL}</code>
          <button className={styles.copy} onClick={copy} type="button">
            {copied ? "copied" : "copy"}
          </button>
        </div>

        <p className={styles.note}>
          Installs the latest build into Applications and clears the macOS warning. On Homebrew,{" "}
          <code className={styles.inline}>brew install --cask ptype</code>. Windows and Linux are
          below.
        </p>
      </section>

      <section className={styles.release}>
        <div className={styles.releaseHead}>
          <h2 className={styles.releaseTitle}>Current build</h2>
          <a className={styles.manifest} href="/downloads/manifest.json">
            manifest
          </a>
        </div>

        {failed ? (
          <p className={styles.state}>
            The release manifest could not be read here. The installer above is the supported path
            on macOS, and the manifest file is still linked.
          </p>
        ) : !release ? (
          <p className={styles.state}>Reading the release manifest.</p>
        ) : (
          <>
            <p className={styles.version}>
              {release.tag}
              <span className={styles.date}>{fmtDate(release.date)}</span>
            </p>

            <ul className={styles.assets}>
              {group(release.assets).map((group) => (
                <li key={group.key} className={styles.asset}>
                  <span className={styles.os}>{group.os}</span>
                  <span className={styles.arch}>{group.arch}</span>
                  <span className={styles.files}>
                    {group.files.map((file) => (
                      <a
                        key={file.name}
                        className={styles.file}
                        href={file.url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setThanks(true)}
                      >
                        <span>{formatOf(file.name)}</span>
                        <span className={styles.size}>{fmtSize(file.size)}</span>
                      </a>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ThanksModal open={thanks} onClose={closeThanks} />
    </>
  );
}
