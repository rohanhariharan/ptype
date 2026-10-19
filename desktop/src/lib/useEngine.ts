import { useCallback, useEffect, useRef, useState } from "react";
import { api, eventsUrl } from "./api";
import type { Config, DeviceInfo, ModelsResp, Project, Snapshot } from "./types";

export interface EngineState {
  online: boolean;
  checking: boolean;
  config: Config | null;
  models: ModelsResp | null;
  snapshot: Snapshot | null;
  info: DeviceInfo | null;
  error: string | null;
  refresh: () => void;
  reloadModels: () => void;
}

export function useEngine(pollMs = 8000): EngineState {
  const [online, setOnline] = useState(false);
  const [checking, setChecking] = useState(true);
  const [config, setConfig] = useState<Config | null>(null);
  const [models, setModels] = useState<ModelsResp | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [info, setInfo] = useState<DeviceInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const modelsReady = useRef(false);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const ok = await api.health();
      setOnline(ok);
      if (ok) {
        const [snap, cfg, inf] = await Promise.all([api.snapshot(), api.config(), api.info()]);
        setSnapshot(snap);
        setConfig(cfg);
        setInfo(inf);
        setError(null);
        if (!modelsReady.current) {
          modelsReady.current = true;
          void api.models().then(setModels).catch(() => {
            modelsReady.current = false;
          });
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void poll();
    const t = setInterval(() => void poll(), pollMs);
    return () => clearInterval(t);
  }, [poll, pollMs]);

  // Live push: the engine streams a ping on every ledger change, so we refresh
  // on that. The interval above is just a slow safety net if the stream drops.
  const pending = useRef<number | null>(null);
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource(eventsUrl());
      es.onmessage = () => {
        if (pending.current != null) return;
        pending.current = window.setTimeout(() => {
          pending.current = null;
          void poll();
        }, 120);
      };
    } catch {
      /* EventSource unavailable — the interval poll covers it */
    }
    return () => {
      if (pending.current != null) window.clearTimeout(pending.current);
      es?.close();
    };
  }, [poll]);

  const refresh = useCallback(() => void poll(), [poll]);
  const reloadModels = useCallback(() => {
    modelsReady.current = true;
    void api.models().then(setModels).catch(() => {});
  }, []);

  return { online, checking, config, models, snapshot, info, error, refresh, reloadModels };
}

export function useModels(): { models: ModelsResp | null; reload: () => void } {
  const [models, setModels] = useState<ModelsResp | null>(null);
  const reload = useCallback(() => {
    void api.models().then(setModels).catch(() => {});
  }, []);
  useEffect(() => reload(), [reload]);
  return { models, reload };
}

export function fmtTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function relTime(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** The project a task belongs to — a thread only carries its todo id. */
export function projectRecord(snapshot: Snapshot | null, todoId: string): Project | undefined {
  for (const p of snapshot?.projects ?? []) {
    if (p.todos.some((t) => t.id === todoId)) return p;
  }
  return undefined;
}

export function projectFor(snapshot: Snapshot | null, todoId: string): string {
  return projectRecord(snapshot, todoId)?.id ?? "";
}

export function progress(todos: { state: string }[]): { done: number; total: number; pct: number } {
  const total = todos.length;
  const done = todos.filter((t) => t.state === "done").length;
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}
