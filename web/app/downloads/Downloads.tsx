"use client";

import { useEffect, useState } from "react";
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
  macos_arm64?: string;
  macos_x64?: string;
  windows_x64?: string;
  windows_arm64?: string;
  linux_x64?: string;
  linux_arm64?: string;
  releases: Release[];
}

function fmtSize(bytes: number): string {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export default function Downloads() {
  const [m, setM] = useState<Manifest | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/downloads/manifest.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`manifest ${r.status}`))))
      .then((d: Manifest) => setM(d))
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  function copy() {
    void navigator.clipboard?.writeText(INSTALL);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  return (
    <main id="top" className={styles.page}>
      <a className={styles.back} href="/">
        ← ptype
      </a>

      <header className={styles.head}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <img src="/motif-icon.png" alt="Motif" width={72} height={72} style={{ borderRadius: 18, display: "block" }} />
          <h1 className={styles.title}>
            Download <span className={styles.rb}>Motif</span>
          </h1>
        </div>
        <p className={styles.sub}>
          Native builds for macOS, Windows, and Linux, served from ptype.app. Motif is the ptype console —
          everything runs on your machine, with no account and no cloud.
        </p>
      </header>

      <div className={styles.install}>
        <div className={styles.installLabel}>One line (macOS)</div>
        <div className={styles.installRow}>
          <code className={styles.code}>{INSTALL}</code>
          <button className={styles.copy} onClick={copy}>
            {copied ? "copied" : "copy"}
          </button>
        </div>
        <div className={styles.installNote}>
          Installs the latest release to <code>/Applications</code> and clears the Gatekeeper warning for you.
          Windows and Linux installers are below.
        </div>
      </div>

      <section className={styles.list}>
        <div className={styles.listHead}>
          <span className={styles.kicker}>current version</span>
          <a className={styles.allLink} href="/downloads/manifest.json">
            manifest.json →
          </a>
        </div>

        {err ? (
          <div className={styles.empty}>Couldn’t load the build manifest ({err}).</div>
        ) : !m ? (
          <div className={styles.empty}>loading…</div>
        ) : (
          m.releases.map((r, i) => (
            <article className={styles.release} key={r.tag}>
              <div className={styles.relHead}>
                <span className={styles.tag}>{r.tag}</span>
                {i === 0 ? <span className={styles.latest}>latest</span> : null}
                <span className={styles.date}>{fmtDate(r.date)}</span>
              </div>
              {r.assets.length === 0 ? (
                <div className={styles.noAssets}>No platform builds in this release.</div>
              ) : (
                <div className={styles.grid}>
                  {r.assets.map((a) => (
                    <a className={styles.dl} key={a.name} href={a.url}>
                      <span className={styles.os}>{a.os}</span>
                      <span className={styles.arch}>{a.arch}</span>
                      <span className={styles.size}>{fmtSize(a.size)}</span>
                    </a>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </section>
    </main>
  );
}
