"use client";

import { useEffect, useState } from "react";
import PixelCard from "./reactbits/PixelCard/PixelCard";
import { IconLocal, IconMemory, IconSimple } from "./PixelIcons";
import styles from "./TypecodePillars.module.css";

const PILLARS: [string, string][] = [
  [
    "Local",
    "The engine, the model and the files stay on your machine. Local is the default; a hosted model is opt-in, per machine.",
  ],
  [
    "Personal",
    "It remembers the project. Every chat is searchable by its contents and reopens where you left it; a long one folds into a brief that carries on without losing the record.",
  ],
  [
    "Simple",
    "One binary and one sentence. Type what you want; it reads the project, makes the change and runs the checks, with no file picker and no plan to approve.",
  ],
];

const ICONS = [IconLocal, IconMemory, IconSimple];

export default function TypecodePillars() {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  const dark = theme === "dark";

  return (
    <div className={styles.grid}>
      {PILLARS.map(([title, body], i) => {
        const Icon = ICONS[i] ?? IconLocal;
        return (
          <div key={title} className={styles.slot}>
            <PixelCard
              theme={theme}
              variant="default"
              colors={dark ? ["#f4f1e9", "#5f88c6"] : ["#14151a", "#5f88c6"]}
              gap={9}
              speed={16}
              pixelSize={2.8}
              opacity={0.55}
              shape="square"
              trigger="hover"
              intro={false}
              spotlight={0.35}
              glow={0.2}
              radius={20}
              style={{ width: "100%", height: "100%" }}
            >
              <div className={styles.body}>
                <Icon className={styles.icon} />
                <div className={styles.text}>
                  <h2 className={styles.title}>{title}</h2>
                  <p className={styles.copy}>{body}</p>
                </div>
              </div>
            </PixelCard>
          </div>
        );
      })}
    </div>
  );
}
