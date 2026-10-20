import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { api } from "../lib/api";
import type { MemoryEntry, RagEdge, RagGraph, RagKind, RagNode, RagResult } from "../lib/types";
import Markdown from "../components/Markdown";

const W = 1000;
const H = 700;

const COLORS: Record<RagKind, string> = {
  index: "#c3b8ff",
  source: "#7cc4ff",
  chunk: "#9be7c4",
  memory: "#ffd28a",
};

const RADIUS: Record<RagKind, number> = {
  index: 17,
  source: 7,
  chunk: 4.5,
  memory: 6,
};

/** Settle a small force layout once; the pane then floats around these spots. */
function settle(P: Map<string, { x: number; y: number }>, edges: RagEdge[], iterations = 180) {
  const ids = [...P.keys()];
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = P.get(ids[i])!;
        const b = P.get(ids[j])!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 4) {
          dx = i % 2 ? 0.5 : -0.5;
          dy = j % 2 ? 0.5 : -0.5;
          d2 = 1;
        }
        const d = Math.sqrt(d2);
        const f = 1400 / d2;
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.x -= fx;
        a.y -= fy;
        b.x += fx;
        b.y += fy;
      }
    }
    for (const e of edges) {
      const a = P.get(e.a);
      const b = P.get(e.b);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const f = (d - 90) * 0.03;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      a.x += fx;
      a.y += fy;
      b.x -= fx;
      b.y -= fy;
    }
    for (const id of ids) {
      const q = P.get(id)!;
      q.x *= 0.985;
      q.y *= 0.985;
    }
  }
}

/** One island per project, and one for Pip's memory. */
function layoutGraph(nodes: RagNode[], edges: RagEdge[]): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (!nodes.length) return out;

  const groupOf = new Map(nodes.map((n) => [n.id, n.group ?? "misc"]));
  const groups = new Map<string, RagNode[]>();
  for (const n of nodes) {
    const g = groupOf.get(n.id)!;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(n);
  }

  const list = [...groups.entries()];
  const cols = Math.max(1, Math.ceil(Math.sqrt(list.length)));
  const rows = Math.max(1, Math.ceil(list.length / cols));
  const pad = 56;
  const cellW = (W - pad * 2) / cols;
  const cellH = (H - pad * 2) / rows;

  list.forEach(([gid, members], gi) => {
    const local = new Map<string, { x: number; y: number }>();
    members.forEach((n, i) => {
      const a = (i / Math.max(1, members.length)) * Math.PI * 2;
      const radius = 34 + members.length * 5;
      local.set(n.id, { x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    });
    const hub = members.find((n) => n.kind === "index");
    if (hub) local.set(hub.id, { x: 0, y: 0 });
    const localEdges = edges.filter((e) => local.has(e.a) && local.has(e.b) && groupOf.get(e.a) === gid);
    settle(local, localEdges);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const q of local.values()) {
      minX = Math.min(minX, q.x);
      minY = Math.min(minY, q.y);
      maxX = Math.max(maxX, q.x);
      maxY = Math.max(maxY, q.y);
    }
    const col = gi % cols;
    const row = Math.floor(gi / cols);
    const cx = pad + col * cellW + cellW / 2;
    const cy = pad + row * cellH + cellH / 2;
    const scale = Math.min((cellW * 0.82) / Math.max(1, maxX - minX), (cellH * 0.82) / Math.max(1, maxY - minY), 2.2);
    for (const [id, q] of local) {
      out.set(id, {
        x: cx + (q.x - (minX + maxX) / 2) * scale,
        y: cy + (q.y - (minY + maxY) / 2) * scale,
      });
    }
  });

  return out;
}

function unit(ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy) || 1;
  return { x: dx / d, y: dy / d };
}

function head(x: number, y: number, dx: number, dy: number, s = 4) {
  const bx = x - dx * s;
  const by = y - dy * s;
  const px = -dy;
  const py = dx;
  return `${x},${y} ${bx + (px * s) / 2},${by + (py * s) / 2} ${bx - (px * s) / 2},${by - (py * s) / 2}`;
}

interface Nudge {
  dx: number;
  dy: number;
}

export default function RAG() {
  const [data, setData] = useState<RagGraph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [ask, setAsk] = useState("");
  const [results, setResults] = useState<RagResult[] | null>(null);
  const [memoryOpen, setMemoryOpen] = useState<MemoryEntry | null>(null);

  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const pan = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const dragNode = useRef<string | null>(null);
  const nudges = useRef<Map<string, Nudge>>(new Map());

  useEffect(() => {
    void api
      .ragGraph()
      .then((g) => {
        setData(g);
        nudges.current = new Map(g.nodes.map((n) => [n.id, { dx: 0, dy: 0 }]));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    let raf = 0;
    const step = () => {
      for (const q of nudges.current.values()) {
        q.dx *= 0.93;
        q.dy *= 0.93;
        if (Math.abs(q.dx) < 0.05) q.dx = 0;
        if (Math.abs(q.dy) < 0.05) q.dy = 0;
      }
      setTick((t) => (t + 1) % 100000);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const base = useMemo(() => layoutGraph(data?.nodes ?? [], data?.edges ?? []), [data]);

  const adj = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const e of data?.edges ?? []) {
      if (!m.has(e.a)) m.set(e.a, new Set());
      if (!m.has(e.b)) m.set(e.b, new Set());
      m.get(e.a)!.add(e.b);
      m.get(e.b)!.add(e.a);
    }
    return m;
  }, [data]);

  const active = selected ?? hover;
  const neighbors = active ? adj.get(active) ?? new Set<string>() : new Set<string>();
  const selectedNode = selected ? data?.nodes.find((n) => n.id === selected) : undefined;
  const backlinks = selected
    ? [...(adj.get(selected) ?? [])].map((id) => data?.nodes.find((n) => n.id === id)).filter((n): n is RagNode => Boolean(n))
    : [];

  const now = performance.now() / 1000;
  const pos = useMemo(() => {
    const out = new Map<string, { x: number; y: number }>();
    (data?.nodes ?? []).forEach((n, i) => {
      const p = base.get(n.id);
      if (!p) return;
      const d = nudges.current.get(n.id) ?? { dx: 0, dy: 0 };
      out.set(n.id, {
        x: p.x + Math.sin(now * 0.5 + i * 1.7) * 4 + d.dx,
        y: p.y + Math.cos(now * 0.4 + i * 2.3) * 3 + d.dy,
      });
    });
    return out;
  }, [data, base, now]);

  function toWorld(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * W;
    const y = ((clientY - rect.top) / rect.height) * H;
    return { x: (x - view.x) / view.k, y: (y - view.y) / view.k };
  }

  function down(e: ReactPointerEvent<SVGSVGElement>) {
    if ((e.target as Element).closest("[data-node]")) return;
    pan.current = { sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function move(e: ReactPointerEvent<SVGSVGElement>) {
    if (dragNode.current) {
      const p = base.get(dragNode.current);
      if (p) {
        const w = toWorld(e.clientX, e.clientY);
        nudges.current.set(dragNode.current, { dx: w.x - p.x, dy: w.y - p.y });
      }
      return;
    }
    if (!pan.current) return;
    const p = pan.current;
    setView((v) => ({ ...v, x: p.ox + (e.clientX - p.sx), y: p.oy + (e.clientY - p.sy) }));
  }

  function up() {
    pan.current = null;
    dragNode.current = null;
  }

  const zoom = (factor: number) => setView((v) => ({ ...v, k: Math.min(2.4, Math.max(0.4, v.k * factor)) }));

  async function refresh() {
    try {
      const g = await api.ragGraph();
      setData(g);
      nudges.current = new Map(g.nodes.map((n) => [n.id, { dx: 0, dy: 0 }]));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function buildIndex() {
    setBusy(true);
    setError(null);
    try {
      await api.ragIndex();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function openNode(id: string) {
    setSelected(id);
    if (!id.startsWith("m:")) return;
    void api
      .memoryGet(id.slice(2))
      .then((r) => setMemoryOpen(r.memory))
      .catch(() => {});
  }

  async function runAsk() {
    const text = ask.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.ragQuery(text);
      setResults(r.results);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const status = data?.status;
  const nodes = data?.nodes ?? [];

  return (
    <div
      style={{
        position: "relative",
        height: "calc(100vh - 0px)",
        margin: "-22px 0 0",
        overflow: "hidden",
        background:
          "radial-gradient(1200px 700px at 50% 45%, rgba(90,90,120,0.10), transparent 65%), var(--bg)",
      }}
    >
      <style>{`
        @keyframes ragflow { to { stroke-dashoffset: -26; } }
        @keyframes ragpulse { 0%,100% { opacity:.16 } 50% { opacity:.5 } }
        .rag-edge-hot { animation: ragflow 1.35s linear infinite; }
        .rag-ring { animation: ragpulse 2.4s ease-in-out infinite; }
        .rag-label { transition: opacity 220ms ease, fill 220ms ease; }
      `}</style>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", height: "100%", display: "block", cursor: pan.current ? "grabbing" : "grab" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        onClick={() => setSelected(null)}
        role="group"
        aria-label="RAG backlink graph"
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {(data?.edges ?? []).map((e) => {
            const A = pos.get(e.a);
            const B = pos.get(e.b);
            if (!A || !B) return null;
            const d = unit(A.x, A.y, B.x, B.y);
            const hot = Boolean(active && (e.a === active || e.b === active));
            const dim = Boolean(active && !hot);
            return (
              <g key={`${e.a}-${e.b}`} opacity={dim ? 0.06 : hot ? 0.9 : 0.2}>
                <line
                  x1={A.x}
                  y1={A.y}
                  x2={B.x}
                  y2={B.y}
                  stroke="currentColor"
                  strokeWidth={hot ? 1.3 : 0.8}
                  strokeDasharray={hot ? "4 7" : undefined}
                  className={hot ? "rag-edge-hot" : undefined}
                />
                <polygon points={head(B.x, B.y, d.x, d.y)} fill="currentColor" opacity={hot ? 1 : 0.5} />
                <polygon points={head(A.x, A.y, -d.x, -d.y)} fill="currentColor" opacity={hot ? 1 : 0.5} />
              </g>
            );
          })}

          {nodes.map((n) => {
            const p = pos.get(n.id);
            if (!p) return null;
            const isActive = active === n.id;
            const isNeighbor = Boolean(active && neighbors.has(n.id));
            const dim = Boolean(active && !isActive && !isNeighbor);
            const r = RADIUS[n.kind];
            const color = COLORS[n.kind];
            const showLabel = n.kind === "index" || n.kind === "source" || isActive || isNeighbor;
            return (
              <g
                key={n.id}
                data-node
                role="button"
                tabIndex={0}
                aria-label={`${n.kind}: ${n.label}`}
                transform={`translate(${p.x} ${p.y})`}
                opacity={dim ? 0.2 : 1}
                style={{ cursor: "pointer", outline: "none", transition: "opacity 220ms ease" }}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover((h) => (h === n.id ? null : h))}
                onFocus={() => setHover(n.id)}
                onBlur={() => setHover((h) => (h === n.id ? null : h))}
                onPointerDown={(ev) => {
                  ev.stopPropagation();
                  dragNode.current = n.id;
                }}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    openNode(n.id);
                  }
                }}
                onClick={(ev) => {
                  ev.stopPropagation();
                  openNode(n.id);
                }}
              >
                <g
                  style={{
                    transform: `scale(${isActive ? 1.2 : isNeighbor ? 1.08 : 1})`,
                    transformBox: "fill-box",
                    transformOrigin: "center",
                    transition: "transform 200ms cubic-bezier(.2,.8,.2,1)",
                  }}
                >
                  {isActive ? <circle className="rag-ring" r={r + 10} fill="none" stroke={color} strokeWidth={1} /> : null}
                  <circle r={r} fill={color} opacity={n.kind === "index" ? 0.95 : 0.9} />
                  {n.kind === "index" ? <circle r={r - 6} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={1.2} /> : null}
                  {showLabel ? (
                    <text
                      className="rag-label"
                      y={r + 15}
                      textAnchor="middle"
                      fontSize={n.kind === "index" ? 11.5 : 10}
                      fill={isActive ? "#f1f1f5" : "#cfcfd6"}
                      opacity={isActive ? 1 : 0.78}
                    >
                      {n.label}
                    </text>
                  ) : null}
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* title + ask */}
      <div style={{ position: "absolute", top: 52, left: 18, display: "grid", gap: 8, maxWidth: 480 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <h1 className="page-title" style={{ margin: 0 }}>RAG</h1>
          <span className="pill ok">local</span>
          <span className="pill">{status?.chunks ?? 0} chunks</span>
          <span className="pill">{status?.files ?? 0} files</span>
          <span className="pill">{status?.embedded ? status.model : "keyword"}</span>
        </div>
        <div className="toolbar" style={{ maxWidth: 460 }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Ask your workspace…"
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runAsk();
            }}
            disabled={busy}
          />
          <button className="btn btn-primary btn-sm" disabled={busy || !ask.trim()} onClick={() => void runAsk()}>
            Ask
          </button>
          <button className="btn btn-sm" disabled={busy} onClick={() => void buildIndex()}>
            {busy ? "…" : status?.chunks ? "Reindex" : "Build index"}
          </button>
        </div>
        {error ? <div className="faint" style={{ fontSize: 12, color: "var(--r4)" }}>{error}</div> : null}
      </div>

      {/* legend */}
      <div
        style={{
          position: "absolute",
          left: 18,
          bottom: 18,
          display: "flex",
          gap: 14,
          alignItems: "center",
          padding: "10px 14px",
          border: "1px solid var(--hair)",
          borderRadius: 999,
          background: "rgba(16,16,18,0.72)",
          backdropFilter: "blur(12px)",
          fontSize: 12,
          color: "var(--muted)",
        }}
      >
        {(Object.keys(COLORS) as RagKind[]).map((k) => (
          <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <span style={{ width: 9, height: 9, borderRadius: 999, background: COLORS[k] }} />
            {k}
          </span>
        ))}
      </div>

      <div style={{ position: "absolute", right: 18, bottom: 18, display: "flex", gap: 6 }}>
        <button className="btn btn-sm" onClick={() => zoom(1.2)} aria-label="Zoom in">+</button>
        <button className="btn btn-sm" onClick={() => zoom(0.83)} aria-label="Zoom out">−</button>
        <button
          className="btn btn-sm"
          onClick={() => {
            setView({ x: 0, y: 0, k: 1 });
            setSelected(null);
            for (const q of nudges.current.values()) {
              q.dx = 0;
              q.dy = 0;
            }
          }}
        >
          Reset
        </button>
      </div>

      {/* results */}
      {results ? (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            left: 18,
            right: 300,
            bottom: 64,
            maxHeight: 210,
            overflowY: "auto",
            padding: 12,
            border: "1px solid var(--hair)",
            borderRadius: 12,
            background: "rgba(16,16,18,0.9)",
            backdropFilter: "blur(14px)",
            display: "grid",
            gap: 4,
          }}
        >
          <div className="toolbar">
            <span className="kicker">results · {results.length}</span>
            <span style={{ flex: 1 }} />
            <button className="btn btn-sm" onClick={() => setResults(null)}>Close</button>
          </div>
          {results.length === 0 ? (
            <div className="faint" style={{ fontSize: 12.5 }}>No matches. Build the index first?</div>
          ) : (
            results.map((r) => (
              <button
                key={`${r.chunkId}-${r.start}`}
                className="btn btn-sm"
                style={{ display: "grid", gap: 2, textAlign: "left", justifyContent: "stretch", height: "auto", padding: "8px 10px" }}
                onClick={() => setSelected(`c:${r.chunkId}`)}
              >
                <span className="mono" style={{ fontSize: 11.5 }}>
                  {r.rel}:{r.start}–{r.end} <span className="faint">· {r.score.toFixed(2)}</span>
                </span>
                <span className="faint" style={{ fontSize: 11.5, whiteSpace: "normal", lineHeight: 1.35 }}>
                  {r.text.replace(/\s+/g, " ").slice(0, 150)}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}

      {/* inspector */}
      {selectedNode ? (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: 18,
            right: 18,
            width: 272,
            maxHeight: "calc(100% - 88px)",
            overflowY: "auto",
            padding: 16,
            border: "1px solid var(--hair)",
            borderRadius: 14,
            background: "rgba(16,16,18,0.86)",
            backdropFilter: "blur(16px)",
            display: "grid",
            gap: 10,
          }}
        >
          <div className="kicker">{selectedNode.kind}</div>
          <div className="mono" style={{ fontSize: 13.5, color: "var(--ink)", whiteSpace: "normal" }}>
            {selectedNode.label}
          </div>
          <div className="faint" style={{ fontSize: 12 }}>Backlinks · {backlinks.length}</div>
          <div style={{ display: "grid", gap: 6 }}>
            {backlinks.slice(0, 12).map((b) => (
              <button
                key={b.id}
                className="btn btn-sm"
                style={{ justifyContent: "flex-start", whiteSpace: "normal", textAlign: "left" }}
                onClick={() => setSelected(b.id)}
              >
                ← {b.label}
              </button>
            ))}
          </div>
          <div className="faint" style={{ fontSize: 11.5, lineHeight: 1.5 }}>
            Every edge is stored both ways, so each of these nodes links back to this one.
          </div>
        </div>
      ) : null}

      {memoryOpen ? (
        <div
          onClick={() => setMemoryOpen(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            background: "rgba(0,0,0,0.55)",
            backdropFilter: "blur(3px)",
            display: "grid",
            placeItems: "center",
            padding: 24,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(760px, 100%)",
              maxHeight: "min(80vh, 760px)",
              overflowY: "auto",
              padding: 22,
              border: "1px solid var(--hair)",
              borderRadius: 16,
              background: "rgba(18,18,20,0.98)",
              boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
              display: "grid",
              gap: 12,
            }}
          >
            <div className="toolbar">
              <div style={{ display: "grid", gap: 3 }}>
                <div className="kicker">memory · {memoryOpen.scope}</div>
                <div className="mono" style={{ fontSize: 11.5, color: "var(--faint)", wordBreak: "break-all" }}>
                  {memoryOpen.file ?? memoryOpen.id}
                </div>
              </div>
              <span style={{ flex: 1 }} />
              <button className="btn btn-sm" onClick={() => setMemoryOpen(null)}>Close</button>
            </div>
            <div className="hr" />
            <Markdown text={memoryOpen.text} />
            <div className="faint" style={{ fontSize: 11.5 }}>
              updated {new Date(memoryOpen.updated_at).toLocaleString()}
              {memoryOpen.agent ? ` · ${memoryOpen.agent}` : ""}
              {memoryOpen.project_id ? ` · ${memoryOpen.project_id}` : ""}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
