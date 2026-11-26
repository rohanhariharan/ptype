"use client";

import { useEffect, useState } from "react";
import PixelCard from "./reactbits/PixelCard/PixelCard";
import { IconLocal, IconCheck, IconRewind } from "./PixelIcons";
import styles from "@/app/home.module.css";

const PILLARS: [string, string][] = [
  [
    "Local by default",
    "Ollama on this machine, or any OpenAI-compatible endpoint you point it at. Your files, the model and the record of what changed stay on your disk.",
  ],
  [
    "Checked, not claimed",
    "Running a check and passing one are recorded separately. Work that nobody verified is marked as such instead of left standing.",
  ],
  [
    "Rewind restores files",
    "Going back forks the conversation and puts every file written since that point back where it was. Not just the transcript.",
  ],
];

const ICONS = [IconLocal, IconCheck, IconRewind];

export default function PillarCards() {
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
    <div className={styles.cardGrid}>
      {PILLARS.map(([title, body], i) => {
        const Icon = ICONS[i] ?? IconLocal;
        return (
          <div key={title} className={styles.cardSlot}>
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
              <div className={styles.cardBody}>
                <Icon className={styles.cardIcon} />
                <div className={styles.cardText}>
                  <h3 className={styles.cardTitle}>{title}</h3>
                  <p className={styles.cardCopy}>{body}</p>
                </div>
              </div>
            </PixelCard>
          </div>
        );
      })}
    </div>
  );
}
