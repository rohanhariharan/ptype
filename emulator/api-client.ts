import type { AgentAction, Project, Seed, SeedKind, Thread } from '../os';

export interface Snapshot {
  projects: Project[];
  threads: Thread[];
  actions: Record<string, AgentAction[]>;
}

export interface SeedInput {
  kind?: SeedKind;
  content: string;
  project_id?: string;
  tags?: string[];
}

/** Thin client for the device API. Mirrors the firmware's HTTPS loop. */
export class ApiClient {
  constructor(
    private base: string,
    private key: string,
  ) {}

  private url(path = ''): string {
    return `${this.base}/api/device/${encodeURIComponent(this.key)}${path}`;
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(this.url(path), init);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as T;
  }

  async health(): Promise<boolean> {
    try {
      const res = await fetch(`${this.base}/api/health`);
      return res.ok;
    } catch {
      return false;
    }
  }

  projects(): Promise<Project[]> {
    return this.json<Project[]>('/projects');
  }

  seeds(): Promise<Seed[]> {
    return this.json<Seed[]>('/seeds');
  }

  snapshot(): Promise<Snapshot> {
    return this.json<Snapshot>('/snapshot');
  }

  /** Run the agent on a task. Returns the updated thread and a fresh snapshot. */
  run(todoId: string): Promise<{ thread: Thread; snapshot: Snapshot }> {
    return this.json<{ thread: Thread; snapshot: Snapshot }>('/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ todoId }),
    });
  }

  fileSeed(input: SeedInput): Promise<Seed> {
    return this.json<Seed>('/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'voice', ...input }),
    });
  }

  /** Stream a text prompt through the LLM proxy, invoking onToken per chunk. */
  async streamPrompt(
    prompt: string,
    onToken: (token: string) => void,
    opts: { name?: string; context?: string } = {},
  ): Promise<string> {
    const res = await fetch(`${this.base}/api/llm/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt, ...opts }),
    });
    if (!res.ok || !res.body) throw new Error(`${res.status} ${res.statusText}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let full = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let sep = buf.indexOf('\n\n');
      while (sep >= 0) {
        const event = buf.slice(0, sep).replace(/^data: /, '').trim();
        buf = buf.slice(sep + 2);
        sep = buf.indexOf('\n\n');
        if (event === '[DONE]') return full;
        try {
          const parsed = JSON.parse(event) as { token?: string; error?: string };
          if (parsed.error) throw new Error(parsed.error);
          if (parsed.token) {
            full += parsed.token;
            onToken(parsed.token);
          }
        } catch {
          /* ignore keep-alive noise */
        }
      }
    }
    return full;
  }
}
