import type { Action } from "../lib/types";

const GLYPH: Record<string, string> = {
  read: "→",
  write: "✎",
  shell: "$",
  test: "✓",
  search: "✱",
  net: "↗",
  think: "+",
  voice: "♪",
};

/** The agent's trajectory as a tool flow: a glyph, the tool and its args, and a
 *  short result — plus "Thought: 2.3s" for think steps. */
export default function Trajectory({ actions }: { actions: Action[] }) {
  if (!actions.length) return null;
  return (
    <div className="tray">
      {actions.map((a, i) => {
        const think = a.kind === "think";
        const glyph = GLYPH[a.kind] ?? "·";
        return (
          <div className={`tray-line${think ? " think" : ""}`} key={a.id ?? i}>
            <span className="tg">{glyph}</span>
            {think ? (
              <span className="tt">
                <span className="tn">Thought</span>
                {a.ms != null ? <span className="tr">{`${(a.ms / 1000).toFixed(1)}s`}</span> : null}
                {a.label ? <span className="ta">{a.label}</span> : null}
              </span>
            ) : (
              <span className="tt">
                <span className="tn">{a.tool ?? a.label}</span>
                {a.args ? <span className="ta">{a.args}</span> : null}
                {a.result ? <span className="tr">{a.result.split("\n")[0]}</span> : null}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
