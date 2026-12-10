import type { Store } from './store';
import { createTransport } from 'nodemailer';
import * as mailbox from './mailbox';
import type { ConnectorEvent, ConnectorKind, ConnectorRecord, EmailConnectorConfig } from '../os';

const EVENTS: ConnectorEvent[] = ['run_done', 'run_error'];

export interface ConnectorInput {
  id?: string;
  kind?: ConnectorKind;
  name?: string;
  url?: string;
  enabled?: boolean;
  events?: ConnectorEvent[];
  config?: EmailConnectorConfig;
}

function cleanEvents(value: unknown): ConnectorEvent[] {
  if (!Array.isArray(value)) return ['run_done', 'run_error'];
  const picked = value.filter((event): event is ConnectorEvent => EVENTS.includes(event as ConnectorEvent));
  return [...new Set(picked)];
}

function cleanUrl(kind: ConnectorKind, value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) throw new Error('webhook URL is required');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('webhook URL is not valid');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('webhook URL must be http or https');
  if (kind === 'slack' && url.hostname !== 'hooks.slack.com') {
    throw new Error('Slack connectors need an incoming webhook URL from hooks.slack.com');
  }
  if (kind === 'discord' && !/(^|\.)discord(app)?\.com$/.test(url.hostname)) {
    throw new Error('Discord connectors need a webhook URL from discord.com');
  }
  if (kind === 'discord' && !url.pathname.includes('/api/webhooks/')) {
    throw new Error('Discord webhook URLs contain /api/webhooks/');
  }
  return url.toString();
}

export function listConnectors(store: Store): ConnectorRecord[] {
  return store.connectors();
}

function cleanEmail(input: EmailConnectorConfig | undefined): EmailConnectorConfig {
  const host = String(input?.host ?? '').trim();
  if (!host) throw new Error('SMTP host is required');
  const port = Number(input?.port ?? 587);
  if (!Number.isFinite(port) || port < 1 || port > 65535) throw new Error('SMTP port is not valid');
  const from = String(input?.from ?? '').trim();
  const to = String(input?.to ?? '').trim();
  if (!from || !from.includes('@')) throw new Error('a from address is required');
  if (!to || !to.includes('@')) throw new Error('a to address is required');
  const imapHost = String(input?.imapHost ?? '').trim();
  const imapPort = input?.imapPort === undefined ? undefined : Number(input.imapPort);
  if (imapHost && (!Number.isFinite(imapPort) || (imapPort as number) < 1 || (imapPort as number) > 65535)) {
    throw new Error('IMAP port is not valid');
  }
  return {
    host,
    port: Math.round(port),
    secure: input?.secure === true,
    user: String(input?.user ?? '').trim(),
    pass: String(input?.pass ?? ''),
    from,
    to,
    imapHost: imapHost || undefined,
    imapPort: imapHost ? Math.round(imapPort as number) : undefined,
    imapSecure: imapHost ? input?.imapSecure !== false : undefined,
  };
}

export function saveConnector(store: Store, input: ConnectorInput): ConnectorRecord {
  const kind: ConnectorKind =
    input.kind === 'discord' || input.kind === 'webhook' || input.kind === 'email' ? input.kind : 'slack';
  const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || `${kind} connector`;
  const email = kind === 'email' ? cleanEmail(input.config) : undefined;
  const url = kind === 'email' ? '' : cleanUrl(kind, input.url);
  return store.saveConnector({
    id: input.id,
    kind,
    name,
    url,
    enabled: input.enabled !== false,
    events: cleanEvents(input.events),
    config: email,
  });
}

export function deleteConnector(store: Store, id: string): boolean {
  return store.deleteConnector(id);
}

export interface SendResult {
  ok: boolean;
  status: number;
  error?: string;
}

/** Post one message to a connector's webhook. For an email connector, `to`
 *  and `subject` may override the connector's own defaults, so one SMTP
 *  connector can address different people. */
export async function sendConnector(
  connector: ConnectorRecord,
  text: string,
  opts?: { to?: string; subject?: string },
): Promise<SendResult> {
  const message = String(text ?? '').trim();
  if (!message) return { ok: false, status: 0, error: 'message is empty' };
  if (connector.kind === 'email') {
    if (!connector.config) return { ok: false, status: 0, error: 'email connector has no SMTP config' };
    try {
      const mailer = createTransport({
        host: connector.config.host,
        port: connector.config.port,
        secure: connector.config.secure,
        auth: connector.config.user ? { user: connector.config.user, pass: connector.config.pass } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      const to = String(opts?.to ?? connector.config.to ?? '').trim();
      if (!to) return { ok: false, status: 0, error: 'no recipient' };
      await mailer.sendMail({
        from: connector.config.from,
        to,
        subject: String(opts?.subject ?? `proto Engine update from ${connector.name}`).slice(0, 200),
        text: message,
      });
      return { ok: true, status: 200 };
    } catch (err) {
      return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
    }
  }
  let body: Record<string, unknown>;
  if (connector.kind === 'slack') body = { text: message.slice(0, 3900) };
  else if (connector.kind === 'discord') body = { content: message.slice(0, 1900) };
  else body = { source: 'ptype', connector: connector.name, text: message.slice(0, 8000) };
  try {
    const res = await fetch(connector.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: detail.slice(0, 300) || res.statusText };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Fan one event out to every enabled connector that subscribes to it. */
export async function notifyConnectors(store: Store, event: ConnectorEvent, text: string): Promise<void> {
  const targets = store.connectors().filter((connector) => connector.enabled && connector.events.includes(event));
  if (!targets.length) return;
  await Promise.all(
    targets.map(async (connector) => {
      const result = await sendConnector(connector, text);
      if (result.ok) {
        store.addEvent({ kind: 'integration', title: `posted to ${connector.name}`, detail: text.slice(0, 240) });
      } else {
        store.addEvent({ kind: 'integration', title: `${connector.name} failed`, detail: result.error?.slice(0, 240) });
      }
    }),
  );
}

/** Send a test message and report what happened. */
export async function testConnector(store: Store, id: string): Promise<SendResult & { connector?: ConnectorRecord }> {
  const connector = store.connector(id);
  if (!connector) return { ok: false, status: 0, error: 'connector not found' };
  const result = await sendConnector(connector, `proto Engine test message from ${connector.name}.`);
  return { ...result, connector };
}

/** Read-only: search a mailbox connected through an email connector. */
export async function readInbox(
  store: Store,
  id: string,
  options: mailbox.MailSearchOptions = {},
): Promise<{ connector: ConnectorRecord; messages: mailbox.MailSummary[] }> {
  const connector = store.connector(id);
  if (!connector) throw new Error('connector not found');
  if (connector.kind !== 'email') throw new Error('only email connectors can read mail');
  const messages = await mailbox.searchMail(connector, options);
  return { connector, messages };
}

/** Read-only: fetch one message by UID. */
export async function readMessage(
  store: Store,
  id: string,
  uid: number,
  mailboxName?: string,
): Promise<{ connector: ConnectorRecord; message: mailbox.MailBody }> {
  const connector = store.connector(id);
  if (!connector) throw new Error('connector not found');
  if (connector.kind !== 'email') throw new Error('only email connectors can read mail');
  const message = await mailbox.readMail(connector, uid, mailboxName);
  return { connector, message };
}
