import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { EngineState } from "../lib/useEngine";
import type { JobPreset, Pip } from "../lib/types";
import PixelPip from "../components/PixelPip";
import JobPresets from "./JobPresets";
import { PIP_COLORS, PIP_COLOR_NAMES, paletteOf } from "../lib/palettes";
import { DEFAULT_PROMPT_ROOT, renderPrompt } from "../lib/jobs";

const ADD = "__add__";

export default function Pips({ engine }: { engine: EngineState }) {
  const [pips, setPips] = useState<Pip[]>([]);
  const [presets, setPresets] = useState<JobPreset[]>([]);
  const [pluginPresets, setPluginPresets] = useState<JobPreset[]>([]);
  const [root, setRoot] = useState(DEFAULT_PROMPT_ROOT);
  const [selected, setSelected] = useState(0);
  const [manage, setManage] = useState(false);
  const [sub, setSub] = useState<"pips" | "presets">("pips");
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(5);
  const [plan, setPlan] = useState("base");
  const timers = useRef<Record<string, number>>({});

  const load = useCallback(() => {
    void api
      .pips()
      .then(setPips)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    void api
      .billing()
      .then((b) => {
        setLimit(b.limits?.pips ?? 5);
        setPlan(b.limits?.plan ?? "base");
      })
      .catch(() => {});
  }, []);

  const loadPresets = useCallback(() => {
    void api
      .presets()
      .then((r) => {
        setPresets(r.presets);
        setPluginPresets(r.pluginPresets ?? []);
        setRoot(r.root);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    loadPresets();
  }, [load, loadPresets]);

  // Returning to the Pips view picks up any preset edits made in Job Presets.
  useEffect(() => {
    if (!manage || sub === "pips") loadPresets();
  }, [manage, sub, loadPresets]);

  useEffect(() => () => Object.values(timers.current).forEach((t) => clearTimeout(t)), []);

  const atLimit = pips.length >= limit;
  const slides: string[] = [...pips.map((p) => p.id), ADD];
  const idx = Math.min(selected, Math.max(0, slides.length - 1));
  const current = slides[idx];
  const pip = current && current !== ADD ? pips.find((p) => p.id === current) ?? null : null;

  // User presets plus the roles every enabled plugin contributes.
  const allPresets = [...presets, ...pluginPresets];

  const presetKey = (job: string): string => {
    const want = (job || "").trim().toLowerCase();
    return allPresets.find((p) => p.key.toLowerCase() === want || p.label.toLowerCase() === want)?.key ?? "custom";
  };

  const cycle = useCallback(
    (dir: number) => {
      setSelected((s) => {
        const n = slides.length;
        if (n <= 1) return 0;
        return (((Math.min(s, n - 1) + dir) % n) + n) % n;
      });
    },
    [slides.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        cycle(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        cycle(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function edit(id: string, patch: Partial<Pip>) {
    setPips((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    clearTimeout(timers.current[id]);
    timers.current[id] = window.setTimeout(() => {
      void api.updatePip(id, patch).catch(() => {});
    }, 350);
  }

  async function hatch() {
    setError(null);
    try {
      const model = engine.models?.models?.[0] ?? "";
      const color = PIP_COLORS[pips.length % PIP_COLORS.length];
      const job = presets[0]?.key ?? "";
      const pip = await api.createPip({ color, model, job, name: `Pip ${pips.length + 1}` });
      setSelected(pips.length);
      setPips((list) => [...list, pip]);
      engine.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function retire(target: Pip) {
    try {
      await api.deletePip(target.id);
      setPips((list) => list.filter((p) => p.id !== target.id));
      setSelected((s) => Math.max(0, s - 1));
      engine.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const models = engine.models?.models ?? [];
  const projects = engine.snapshot?.projects ?? [];

  return (
    <div className={`page-inner${manage && sub === "presets" ? "" : " pips-frame"}`}>
      <div className="pips-head">
        <h1 className="page-title">Pips</h1>
        <span className="muted" style={{ fontSize: 11.5, marginLeft: 12 }}>
          {pips.length} / {limit}
        </span>
        <span className="spacer" style={{ flex: 1 }} />
        {manage ? (
          <div className="subtabs">
            <button className={sub === "pips" ? "on" : ""} onClick={() => setSub("pips")}>
              Pips
            </button>
            <button className={sub === "presets" ? "on" : ""} onClick={() => setSub("presets")}>
              Job Presets
            </button>
          </div>
        ) : null}
        <button className="btn btn-sm" onClick={() => setManage((m) => !m)}>
          {manage ? "Done" : "Manage Pips"}
        </button>
      </div>

      {manage && sub === "presets" ? (
        <JobPresets onChanged={loadPresets} />
      ) : (
        <div className="pips-carousel">
          <button className="pips-nav left" disabled={slides.length <= 1} onClick={() => cycle(-1)} aria-label="previous pip">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>

          <button className="pips-nav right" disabled={slides.length <= 1} onClick={() => cycle(1)} aria-label="next pip">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>

          <div className="pips-slide" key={current ?? "empty"}>
            {pip ? (
              <>
                <div className="pips-hero">
                  <div className="pixel-portrait">
                    <PixelPip state="idle" size={156} color={paletteOf(pip.color)[3]} />
                  </div>
                </div>

                <input
                  className="pips-title"
                  value={pip.name}
                  onChange={(e) => edit(pip.id, { name: e.target.value })}
                  aria-label="pip name"
                  spellCheck={false}
                />

                <div className="pips-attrs panel pad">
                  <div className="pips-row">
                    <span className="kicker">colour</span>
                    <div className="pips-swatches">
                      {PIP_COLORS.map((c) => (
                        <button
                          key={c}
                          title={PIP_COLOR_NAMES[c]}
                          aria-label={PIP_COLOR_NAMES[c]}
                          onClick={() => edit(pip.id, { color: c })}
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 4,
                            padding: 0,
                            cursor: "pointer",
                            background: paletteOf(c)[3],
                            border: pip.color === c ? "2px solid var(--ink)" : "1px solid var(--hair-2)",
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="pips-row">
                    <span className="kicker">model</span>
                    <select className="input select" value={pip.model} onChange={(e) => edit(pip.id, { model: e.target.value })} aria-label="pip model">
                      <option value="">default · active provider</option>
                      {models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                      {pip.model && !models.includes(pip.model) ? <option value={pip.model}>{pip.model} · missing</option> : null}
                    </select>
                  </div>

                  <div className="pips-row">
                    <span className="kicker">project</span>
                    <select
                      className="input select"
                      value={pip.project_id ?? ""}
                      onChange={(e) => edit(pip.id, { project_id: e.target.value })}
                      aria-label="pip project"
                    >
                      <option value="">any project</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pips-row">
                    <span className="kicker">job</span>
                    <select
                      className="input select"
                      value={presetKey(pip.job)}
                      onChange={(e) => {
                        const v = e.target.value;
                        edit(pip.id, { job: v === "custom" ? (presetKey(pip.job) === "custom" ? pip.job : "") : v });
                      }}
                      aria-label="job preset"
                    >
                      {allPresets.map((p) => (
                        <option key={p.id} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                      <option value="custom">Custom…</option>
                    </select>
                  </div>

                  {presetKey(pip.job) === "custom" ? (
                    <div className="pips-row">
                      <span className="kicker" />
                      <input
                        className="input"
                        placeholder="describe the job"
                        value={pip.job}
                        onChange={(e) => edit(pip.id, { job: e.target.value })}
                        aria-label="pip job"
                      />
                    </div>
                  ) : null}

                  <pre className="pips-prompt">{renderPrompt(root, allPresets, pip.job)}</pre>

                  <div className="hr" />

                  <div className="pips-actions">
                    <span className="spacer" style={{ flex: 1 }} />
                    <button className="btn btn-sm" onClick={() => void retire(pip)}>
                      Retire
                    </button>
                  </div>
                </div>
              </>
            ) : atLimit ? (
              <div className="pips-limit">
                <strong>Pip limit reached</strong>
                <span>
                  {pips.length} of {limit} on {plan === "base" ? "Base" : plan}. Add a licence in Settings → Account for more.
                </span>
              </div>
            ) : (
              <>
                <button className="pips-add" onClick={() => void hatch()} aria-label="hatch a pip">
                  +
                </button>
                <div className="muted" style={{ fontSize: 14 }}>
                  {pips.length === 0 ? "hatch your first pip" : "hatch another pip"}
                </div>
              </>
            )}
          </div>

          <div className="pips-position">
            {idx + 1} / {slides.length}
          </div>

          {error ? <div style={{ color: "var(--ember)", fontSize: 12.5 }}>{error}</div> : null}
        </div>
      )}
    </div>
  );
}
