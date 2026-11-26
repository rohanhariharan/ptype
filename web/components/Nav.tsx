"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import PillNav from "./reactbits/PillNav/PillNav";
import ThemeToggle from "./ThemeToggle";
import PlatformIcon from "./PlatformIcon";
import PtypeMark from "./PtypeMark";
import styles from "./Nav.module.css";

const LINKS: { label: string; href: string }[] = [
  { label: "Typecode", href: "/typecode" },
  { label: "Docs", href: "/docs" },
];

const MINIMAL: { label: string; href: string }[] = [
  { label: "Docs", href: "/docs" },
  { label: "For agents", href: "/foragents" },
];

export default function Nav({ minimal = false }: { minimal?: boolean }) {
  const path = usePathname();
  const items = minimal ? MINIMAL : LINKS;
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return (
    <header className={styles.bar}>
      <div className={styles.inner}>
        <a className={styles.brand} href="/" aria-label="ptype home">
          <PtypeMark className={styles.mark} />
          <span className={styles.wordmark}>ptype</span>
        </a>

        <PillNav
          theme={theme}
          layout="joined"
          size="md"
          surface="glass"
          itemStyle="pill"
          hoverEffect="glide"
          indicator="pill"
          highlightColor="#33568c"
          highlightTextColor="#ffffff"
          textColor={theme === "dark" ? "#e7e3d9" : "#2b2b2b"}
          items={[
            ...items,
            {
              label: "Get for macOS",
              href: "/docs#install",
              icon: <PlatformIcon os="macos" size={13} />,
            },
          ]}
          activeHref={path}
          intro
          collapse="auto"
        />

        <ThemeToggle />
      </div>
    </header>
  );
}
