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

  streamChat: async (
    messages: { role: string; content: string }[],
    opts: { system?: string; numPredict?: number; onToken: (t: string) => void; signal?: AbortSignal },
  ): Promise<void> => {
    const res = await fetch(getBase() + "/api/llm/stream", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages, system: opts.system, name: "Pip", numPredict: opts.numPredict }),
      signal: opts.signal,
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
        try {
          const ev = JSON.parse(data) as { token?: string; error?: string };
          if (ev.error) throw new Error(ev.error);
          if (ev.token) opts.onToken(ev.token);
        } catch (e) {
          if (e instanceof Error && e.message && !e.message.includes("JSON")) throw e;
        }
      }
    }
  },
};
