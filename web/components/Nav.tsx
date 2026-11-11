"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import ThemeToggle from "./ThemeToggle";
import PtypeMark from "./PtypeMark";

const LINKS: [string, string][] = [
  ["/typecode", "Typecode 4"],
  ["/autonomy", "Autonomy"],
  ["/pricing", "Pricing"],
  ["/docs", "Docs"],
];

const MINIMAL: [string, string][] = [
  ["/docs", "Docs"],
  ["/foragents", "For agents"],
];

export default function Nav({ minimal = false }: { minimal?: boolean }) {
  const path = usePathname();
  const links = minimal ? MINIMAL : LINKS;
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const current = (href: string) => path === href || (href !== "/" && path.startsWith(`${href}/`));

  return (
    <header className="sitebar">
      <nav className="sitebar-inner" aria-label="Primary">
        <a className="sitebrand" href="/" aria-label="ptype home">
          <PtypeMark className="mark" />
          <span className="wordmark">ptype</span>
        </a>

        <div className="sitenav">
          {links.map(([href, label]) => (
            <a key={href} href={href} aria-current={current(href) ? "page" : undefined}>
              {label}
            </a>
          ))}
        </div>

        <span className="nav-right">
          <a className="nav-download" href="/downloads">
            Download
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v12M7 11l5 5 5-5" />
            </svg>
          </a>
          <ThemeToggle />
          <button
            type="button"
            className="nav-menu-button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </span>

        {open ? (
          <div className="nav-drawer" id="site-menu">
            {links.map(([href, label]) => (
              <a key={href} href={href} aria-current={current(href) ? "page" : undefined}>
                {label}
              </a>
            ))}
          </div>
        ) : null}
      </nav>
    </header>
  );
}
