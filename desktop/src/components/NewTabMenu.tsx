import { Fragment, useEffect, useRef } from "react";
import type { Section } from "../lib/types";
import { TAB_GROUPS, TAB_TYPES } from "../lib/tabCatalog";

const GROUP_LABEL = new Map(TAB_GROUPS.map((g) => [g.id, g.label]));

export default function NewTabMenu({
  onPick,
  onClose,
}: {
  onPick: (section: Section) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointer = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  let lastGroup = "";

  return (
    <div className="newtab-menu panel" role="menu" aria-label="New tab" ref={ref}>
      <div className="newtab-head">
        <span>new tab</span>
        <span className="keycap">esc</span>
      </div>
      <div className="newtab-list">
        {TAB_TYPES.filter((tab) => !tab.hidden).map((tab) => {
          const showGroup = tab.group !== lastGroup;
          lastGroup = tab.group;
          return (
            <Fragment key={tab.section}>
              {showGroup ? <div className="newtab-group">{GROUP_LABEL.get(tab.group) ?? tab.group}</div> : null}
              <button className="newtab-item" role="menuitem" onClick={() => onPick(tab.section)}>
                <span className="newtab-icon">{tab.icon}</span>
                <span className="newtab-label">{tab.label}</span>
              </button>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
