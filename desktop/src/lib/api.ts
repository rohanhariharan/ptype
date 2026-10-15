import type {
  Config,
  DeviceInfo,
  ModelsResp,
  NewRequest,
  ProviderConfig,
  Snapshot,
  Todo,
} from "./types";

const BASE_KEY = "ptype.base";
const DEVICE_KEY = "ptype.key";

export function getBase(): string {
  return localStorage.getItem(BASE_KEY) || "http://localhost:8787";
}
export function setBase(url: string): void {
  localStorage.setItem(BASE_KEY, url.replace(/\/$/, ""));
}
export function getDeviceKey(): string {
  return localStorage.getItem(DEVICE_KEY) || "dev-demo";
}
export function setDeviceKey(k: string): void {
  localStorage.setItem(DEVICE_KEY, k);
}

async function j<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(getBase() + path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const b = (await res.json()) as { error?: string };
      if (b.error) msg = b.error;
    } catch {
      /* non-json */
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

type StreamEvent = { token?: string; action?: { name?: string; label: string }; error?: string };

/** POST to the engine's SSE stream and hand each event to `onEvent`. */
async function openStream(body: unknown, onEvent: (ev: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(getBase() + "/api/llm/stream", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`llm: ${res.status} ${res.statusText}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      let ev: StreamEvent;
      try {
        ev = JSON.parse(data) as StreamEvent;
      } catch {
        continue;
      }
      onEvent(ev);
    }
  }
}

export const api = {
  health: () => j<{ ok: boolean }>("/api/health").then(() => true).catch(() => false),

  config: () => j<Config>("/api/config"),

  setProvider: (p: Partial<ProviderConfig>) =>
    j<Config & ProviderConfig>("/api/config", { method: "POST", body: JSON.stringify(p) }),

  models: () => j<ModelsResp>("/api/models"),

  info: (key = getDeviceKey()) => j<DeviceInfo>(`/api/device/${encodeURIComponent(key)}`),

  snapshot: (key = getDeviceKey()) => j<Snapshot>(`/api/device/${encodeURIComponent(key)}/snapshot`),

  createProject: (title: string, description = "", dueHours?: number, bufferHours?: number) =>
    j<{ project: { id: string; title: string } }>(`/api/device/${encodeURIComponent(getDeviceKey())}/projects`, {
      method: "POST",
      body: JSON.stringify({ title, description, dueHours, bufferHours }),
    }),

  createRequests: (requests: NewRequest[]) =>
    j<{ created: Todo[] }>(`/api/device/${encodeURIComponent(getDeviceKey())}/requests`, {
      method: "POST",
      body: JSON.stringify({ requests }),
    }),

  run: (todoId: string) =>
    j<{ thread: { messages: { role: string; text: string }[] }; snapshot: Snapshot }>(
      `/api/device/${encodeURIComponent(getDeviceKey())}/run`,
      { method: "POST", body: JSON.stringify({ todoId }) },
    ),

  seed: (content: string, projectId = "") =>
    j<unknown>(`/api/device/${encodeURIComponent(getDeviceKey())}/query`, {
      method: "POST",
      body: JSON.stringify({ kind: "text", content, project_id: projectId }),
    }),

  consultMcp: (name: string) =>
    j<{ ok: boolean }>(`/api/device/${encodeURIComponent(getDeviceKey())}/mcp`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  clearAll: () => j<{ ok: boolean }>("/api/dev/clear", { method: "POST" }),

  streamChat: (
    messages: { role: string; content: string }[],
    opts: { system?: string; numPredict?: number; onToken: (t: string) => void; signal?: AbortSignal },
  ): Promise<void> =>
    openStream(
      { messages, system: opts.system, name: "Pip", numPredict: opts.numPredict },
      (ev) => {
        if (ev.error) throw new Error(ev.error);
        if (ev.token) opts.onToken(ev.token);
      },
      opts.signal,
    ),

  /** The tool loop: Pip can actually act (create projects/requests, plan, run
   *  agents) and each action streams back as it happens. */
  streamTools: (
    messages: { role: string; content: string }[],
    opts: {
      system?: string;
      automode?: boolean;
      onToken: (t: string) => void;
      onAction: (a: { name?: string; label: string }) => void;
      signal?: AbortSignal;
    },
  ): Promise<void> =>
    openStream(
      { messages, system: opts.system, tools: true, automode: !!opts.automode, name: "Pip" },
      (ev) => {
        if (ev.error) throw new Error(ev.error);
        if (ev.token) opts.onToken(ev.token);
        if (ev.action) opts.onAction(ev.action);
      },
      opts.signal,
    ),
};
