import { AGENT_LOGOS, FLAME, CX, CY, PIP_R, CH, LOGO, at, unit, head } from "./meshAgents";

export interface MeshWorker {
  /** "pip" draws the Pip flame; "provider" draws the owner's logo. */
  kind: "pip" | "provider";
}
export interface MeshProvider {
  index: number;
  working: boolean;
  workers: MeshWorker[];
}
/** A directed message between two providers (roster indices). */
export interface MeshMessage {
  from: number;
  to: number;
  count: number;
  opacity?: number;
}

const SAT_R = 10;
const SAT_LOGO = 12;
const SAT_DIST = CH + SAT_R + 6; // outward from the provider
const SAT_SPREAD = 0.24; // radians between satellites
const CENTER_DIST = PIP_R + SAT_R + 8;

/** Position of satellite j of k, fanned outward from (cx,cy) along `base`. */
function satPos(cx: number, cy: number, base: number, j: number, k: number, dist: number) {
  const theta = base + (j - (k - 1) / 2) * SAT_SPREAD;
  return { x: cx + Math.cos(theta) * dist, y: cy + Math.sin(theta) * dist };
}

function Satellite({ x, y, kind, index, live }: { x: number; y: number; kind: "pip" | "provider"; index: number; live: boolean }) {
  return (
    <g className={`tz-sat${live ? " live" : ""}`} transform={`translate(${x} ${y})`}>
      <circle r={SAT_R} />
      {kind === "pip" ? (
        <svg x={-SAT_LOGO / 2} y={-SAT_LOGO / 2} width={SAT_LOGO} height={SAT_LOGO} viewBox="0 0 600 630">
          <g className="flame" transform="translate(0,630) scale(0.1,-0.1)">
            {FLAME.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
        </svg>
      ) : (
        <svg x={-SAT_LOGO / 2} y={-SAT_LOGO / 2} width={SAT_LOGO} height={SAT_LOGO} viewBox={AGENT_LOGOS[index].viewBox ?? "0 0 24 24"}>
          {AGENT_LOGOS[index].paths.map((d, k) => (
            <path key={k} d={d} />
          ))}
        </svg>
      )}
    </g>
  );
}

/** The Tachyon figure, live. Working providers fire their ray into Pip; Pip fans
 *  rays out to the rest. A provider's working group — the pips/agents it deputed —
 *  hangs off it as smaller satellites. */
export default function MeshFigure({
  providers,
  centerWorkers,
  messages = [],
}: {
  providers: MeshProvider[];
  centerWorkers: MeshWorker[];
  messages?: MeshMessage[];
}) {
  const byIndex = new Map(providers.map((p) => [p.index, p]));
  const chambers = AGENT_LOGOS.map((logo, i) => ({ logo, i, ...at(i) }));
  const working = providers.filter((p) => p.working);
  const workKey = working.map((p) => p.index).join(",");

  const inRays = working.map((p) => {
    const c = chambers[p.index];
    const d = unit(c.x, c.y, CX, CY);
    return { i: p.index, from: { x: c.x + d.x * (CH + 1), y: c.y + d.y * (CH + 1) }, to: { x: CX - d.x * (PIP_R + 2), y: CY - d.y * (PIP_R + 2) }, d };
  });
  const outRays = chambers
    .filter((c) => !byIndex.get(c.i)?.working)
    .map((c) => {
      const d = unit(CX, CY, c.x, c.y);
      return { i: c.i, from: { x: CX + d.x * (PIP_R + 2), y: CY + d.y * (PIP_R + 2) }, to: { x: c.x - d.x * (CH + 2), y: c.y - d.y * (CH + 2) }, d };
    });

  return (
    <figure className="tachyon-fig" aria-label="Tachyon mesh — working agents report into Pip, which fans work out to the rest">
      <svg viewBox="0 0 360 360" role="img">
        <g className="tz-shot" key={workKey}>
          {outRays.map((o) => (
            <g key={`o${o.i}`}>
              <line className="tz-ray out" pathLength={1} x1={o.from.x} y1={o.from.y} x2={o.to.x} y2={o.to.y} />
              <polygon className="tz-head out" points={head(o.to.x, o.to.y, o.d.x, o.d.y)} />
            </g>
          ))}
          {inRays.map((o) => (
            <g key={`i${o.i}`}>
              <line className="tz-ray" pathLength={1} x1={o.from.x} y1={o.from.y} x2={o.to.x} y2={o.to.y} />
              <polygon className="tz-head" points={head(o.to.x, o.to.y, o.d.x, o.d.y)} />
            </g>
          ))}
        </g>

        {/* agent → agent messages */}
        <g className="tz-messages">
          {messages.map((m) => {
            const A = chambers[m.from];
            const B = chambers[m.to];
            if (!A || !B || m.from === m.to) return null;
            const mx = (A.x + B.x) / 2;
            const my = (A.y + B.y) / 2;
            const dx = B.x - A.x;
            const dy = B.y - A.y;
            const dl = Math.hypot(dx, dy) || 1;
            // bow each direction to its own side so A→B and B→A don't overlap
            const bow = (m.from < m.to ? 1 : -1) * 30;
            const cx = mx + (-dy / dl) * bow;
            const cy = my + (dx / dl) * bow;
            const da = unit(A.x, A.y, cx, cy);
            const db = unit(cx, cy, B.x, B.y);
            const f = { x: A.x + da.x * (CH + 2), y: A.y + da.y * (CH + 2) };
            const t = { x: B.x - db.x * (CH + 8), y: B.y - db.y * (CH + 8) };
            return (
              <g className="tz-msg" key={`${m.from}-${m.to}`} style={{ opacity: m.opacity ?? 1 }}>
                <path d={`M${f.x} ${f.y} Q ${cx} ${cy} ${t.x} ${t.y}`} />
                <polygon points={head(t.x, t.y, db.x, db.y)} />
                <text x={cx} y={cy - 4} textAnchor="middle">
                  {m.count}
                </text>
              </g>
            );
          })}
        </g>

        <g className="tz-chambers">
          {chambers.map((c) => {
            const p = byIndex.get(c.i);
            const cls = `tz-chamber${p?.working ? " live" : ""}${p && !p.working ? " used" : ""}`;
            return (
              <g key={c.i} className={cls}>
                <title>{c.logo.name}</title>
                <circle cx={c.x} cy={c.y} r={CH} />
                <svg x={c.x - LOGO / 2} y={c.y - LOGO / 2} width={LOGO} height={LOGO} viewBox={c.logo.viewBox ?? "0 0 24 24"}>
                  {c.logo.paths.map((d, k) => (
                    <path key={k} d={d} />
                  ))}
                </svg>
              </g>
            );
          })}
        </g>

        {/* working groups — satellites hanging off each provider */}
        {providers.map((p) => {
          const c = chambers[p.index];
          const base = Math.atan2(c.y - CY, c.x - CX);
          return p.workers.map((w, j) => {
            const pos = satPos(c.x, c.y, base, j, p.workers.length, SAT_DIST);
            return <Satellite key={`w-${p.index}-${j}`} x={pos.x} y={pos.y} kind={w.kind} index={p.index} live={p.working} />;
          });
        })}

        {/* Pip's own working group — the pips it deputed */}
        {centerWorkers.map((w, j) => {
          const theta = -Math.PI / 2 + (j * (2 * Math.PI)) / Math.max(centerWorkers.length, 1);
          const pos = { x: CX + Math.cos(theta) * CENTER_DIST, y: CY + Math.sin(theta) * CENTER_DIST };
          return <Satellite key={`cw-${j}`} x={pos.x} y={pos.y} kind={w.kind} index={0} live={false} />;
        })}

        <g className="tz-pip">
          <circle cx={CX} cy={CY} r={PIP_R} />
          <svg x={CX - 13} y={CY - 14} width={26} height={29} viewBox="0 0 600 630">
            <g className="flame" transform="translate(0,630) scale(0.1,-0.1)">
              {FLAME.map((d, i) => (
                <path key={i} d={d} />
              ))}
            </g>
          </svg>
        </g>
      </svg>
    </figure>
  );
}
