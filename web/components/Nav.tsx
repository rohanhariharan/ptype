"use client";

import { useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";

const LINKS: [string, string][] = [
  ["/#how", "How it works"],
  ["/tour", "Tour"],
  ["/tachyon", "Tachyon"],
  ["/memory", "Memory"],
  ["/docs", "Docs"],
  ["/foragents", "For agents"],
];

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 240" aria-hidden="true">
      <mask id="pt-mark-eyes">
        <rect width="240" height="240" fill="#fff" />
        <rect x="106" y="146" width="11" height="32" rx="5.5" fill="#000" />
        <rect x="123" y="146" width="11" height="32" rx="5.5" fill="#000" />
      </mask>
      <path
        d="M120 38 C128 72 152 84 164 110 C177 138 173 174 148 195 C135 206 105 206 92 195 C67 174 63 138 76 110 C88 84 112 72 120 38 Z"
        fill="currentColor"
        mask="url(#pt-mark-eyes)"
      />
    </svg>
  );
}

export default function Nav({ minimal = false }: { minimal?: boolean }) {
  const [open, setOpen] = useState(false);
  const links = minimal ? LINKS.filter(([href]) => href === "/docs" || href === "/foragents") : LINKS;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="topbar">
      <nav className="wrap topbar-inner" aria-label="Primary">
        <svg className="liq-defs" width="0" height="0" aria-hidden="true" focusable="false">
          <filter
            id="liquid-lensing"
            x="-12%"
            y="-12%"
            width="124%"
            height="124%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="0.2" result="src" />
            <feImage href="/dispmap.png" preserveAspectRatio="none" result="map" />
            <feDisplacementMap
              in="src"
              in2="map"
              xChannelSelector="R"
              yChannelSelector="G"
              scale="30"
              result="displaced"
            />
            <feImage href="/specmap.png" preserveAspectRatio="none" result="spec" />
            <feComposite in="displaced" in2="spec" operator="in" result="specLit" />
            <feComponentTransfer in="spec" result="specFaded">
              <feFuncA type="linear" slope="0.35" />
            </feComponentTransfer>
            <feBlend in="specLit" in2="displaced" mode="normal" result="withSpec" />
            <feBlend in="specFaded" in2="withSpec" mode="normal" />
          </filter>
        </svg>

        <span className="glass" aria-hidden="true" />

        <a className="brand" href="#top" aria-label="ptype home">
          <Mark className="mark" />
          ptype
        </a>

        <div className="topnav">
          {links.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </div>

        {!minimal ? (
          <a className="btn btn-primary btn-sm topbar-cta" href="/downloads">
            Download
          </a>
        ) : null}

        <ThemeToggle />

        <button
          type="button"
          className="nav-toggle"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <span />
          <span />
          <span />
        </button>

        <div className={`nav-menu${open ? " open" : ""}`}>
          {links.map(([href, label]) => (
            <a key={href} href={href} onClick={() => setOpen(false)}>
              {label}
            </a>
          ))}
          {!minimal ? (
            <a href="/downloads" onClick={() => setOpen(false)}>
              Download
            </a>
          ) : null}
        </div>
      </nav>
    </header>
  );
}
