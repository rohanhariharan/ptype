import type { Store } from './store';

/**
 * Tachyon Table — our version of NetworkTables. A live key/value topic tree over
 * the ledger: humans and machines read it, and watch it via the event bus. The
 * agent-side door (MCP verbs) and this table are two views of the same ledger.
 */
export interface Topic {
  topic: string;
  type: 'number' | 'string' | 'boolean' | 'string[]';
  value: number | string | boolean | string[];
}

/** Project the current ledger state into the topic tree. */
export function buildTable(store: Store): Topic[] {
  const out: Topic[] = [];
  const num = (topic: string, value: number) => out.push({ topic, type: 'number', value });
  const str = (topic: string, value: string) => out.push({ topic, type: 'string', value });
  const bool = (topic: string, value: boolean) => out.push({ topic, type: 'boolean', value });

  // ledger
  const events = store.listEvents();
  num('/tachyon/ledger/events', events.length);
  num('/tachyon/ledger/cursor', events.length ? events[events.length - 1].id : 0);

  // agents (MCP clients)
  const agents = store.agents();
  const now = Date.now();
  num('/tachyon/agents/count', agents.length);
  for (const a of agents) {
    str(`/tachyon/agents/${a.name}/kind`, a.kind);
    num(`/tachyon/agents/${a.name}/calls`, a.calls);
    bool(`/tachyon/agents/${a.name}/working`, now - a.last_seen < 15000);
  }

  // providers — working groups keyed off pip attribution
  const byProvider = new Map<string, number>();
  for (const p of store.pips()) {
    const k = (p.provider || 'ptype').toLowerCase();
    byProvider.set(k, (byProvider.get(k) ?? 0) + 1);
  }
  num('/tachyon/providers/count', byProvider.size);
  for (const [prov, n] of byProvider) num(`/tachyon/providers/${prov}/workers`, n);

  // tasks — Interlink projection (blocked/ready/running/done/flagged)
  const tasks = store.ledgerTasks();
  num('/tachyon/tasks/total', tasks.length);
  num('/tachyon/tasks/ready', tasks.filter((t) => t.interlink === 'ready').length);
  num('/tachyon/tasks/blocked', tasks.filter((t) => t.interlink === 'blocked').length);
  num('/tachyon/tasks/running', tasks.filter((t) => t.interlink === 'running').length);
  num('/tachyon/tasks/done', tasks.filter((t) => t.interlink === 'done').length);
  num('/tachyon/tasks/flagged', tasks.filter((t) => t.interlink === 'flagged').length);

  // handoffs — provider → provider work transfers
  for (const h of store.handoffs()) num(`/tachyon/handoffs/${h.from_provider}__${h.to_provider}`, h.count);

  // messages — unread per connected agent
  for (const a of agents) num(`/tachyon/messages/${a.name}/unread`, store.unreadMessages(a.name));

  // jobs
  const jobs = store.jobs();
  num('/tachyon/jobs/running', jobs.filter((j) => j.status === 'running' || j.status === 'queued').length);
  num('/tachyon/jobs/total', jobs.length);

  return out;
}

export function cursorOf(store: Store): number {
  const events = store.listEvents();
  return events.length ? events[events.length - 1].id : 0;
}
