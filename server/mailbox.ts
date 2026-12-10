/** Read-only mailbox access over IMAP.
 *
 *  proto Engine can already send mail through an email connector; this module lets
 *  the agent look at what is in the mailbox. Nothing here writes flags, moves
 *  messages, deletes anything or sends mail — the client only opens a mailbox,
 *  searches and fetches.
 */
import { ImapFlow, type FetchMessageObject, type MessageAddressObject } from 'imapflow';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import type { ConnectorRecord, EmailConnectorConfig } from '../os';

export interface MailSearchOptions {
  query?: string;
  limit?: number;
  mailbox?: string;
}

export interface MailSummary {
  uid: number;
  subject: string;
  from: string;
  date: string;
  seen: boolean;
}

export interface MailBody extends MailSummary {
  to: string;
  cc: string;
  text: string;
  attachments: Array<{ filename: string; size: number; type: string }>;
}

interface ImapTarget {
  host: string;
  port: number;
  secure: boolean;
}

const DEFAULT_MAILBOX = 'INBOX';
const MAX_TEXT = 12_000;

function isGmail(cfg: EmailConnectorConfig): boolean {
  const host = `${cfg.imapHost ?? ''} ${cfg.host} ${cfg.user}`.toLowerCase();
  return host.includes('gmail') || host.includes('googlemail');
}

/** IMAP endpoint for a connector. Gmail is derived from its SMTP host so an
 *  existing Gmail connector only needs the password it already has. */
function imapTarget(cfg: EmailConnectorConfig): ImapTarget {
  const explicit = String(cfg.imapHost ?? '').trim();
  const host = explicit || (isGmail(cfg) ? 'imap.gmail.com' : '');
  if (!host) throw new Error('this connector has no IMAP host; add one to read mail');
  const port = Number(cfg.imapPort ?? 993);
  if (!Number.isFinite(port) || port < 1 || port > 65535) throw new Error('IMAP port is not valid');
  return { host, port: Math.round(port), secure: cfg.imapSecure !== false };
}

function auth(cfg: EmailConnectorConfig): { user: string; pass: string } {
  const user = String(cfg.user || cfg.from || '').trim();
  const pass = String(cfg.pass ?? '');
  if (!user || !pass) throw new Error('this connector needs a username and password to read mail');
  return { user, pass };
}

async function withMailbox<T>(
  cfg: EmailConnectorConfig,
  mailbox: string | undefined,
  run: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  const target = imapTarget(cfg);
  const client = new ImapFlow({
    host: target.host,
    port: target.port,
    secure: target.secure,
    auth: auth(cfg),
    logger: false,
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 30_000,
  });
  await client.connect();
  const lock = await client.getMailboxLock(mailbox?.trim() || DEFAULT_MAILBOX);
  try {
    return await run(client);
  } finally {
    lock.release();
    await client.logout().catch(() => undefined);
  }
}

function formatAddresses(list?: MessageAddressObject[]): string {
  if (!list?.length) return '';
  return list
    .map((item) => (item.name ? `${item.name} <${item.address ?? ''}>` : item.address ?? ''))
    .filter(Boolean)
    .join(', ');
}

function iso(value: Date | string | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

function summaryOf(message: FetchMessageObject): MailSummary {
  const envelope = message.envelope;
  return {
    uid: message.uid,
    subject: envelope?.subject?.trim() || '(no subject)',
    from: formatAddresses(envelope?.from) || '(unknown sender)',
    date: iso(message.internalDate ?? envelope?.date),
    seen: message.flags?.has('\\Seen') ?? false,
  };
}

/** Strip tags from an HTML-only message so the model gets readable text. */
function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function bodyText(parsed: ParsedMail): string {
  const text = (parsed.text ?? '').trim();
  if (text) return text.slice(0, MAX_TEXT);
  const html = typeof parsed.html === 'string' ? parsed.html : '';
  return htmlToText(html).slice(0, MAX_TEXT);
}

function addressText(value: AddressObject | AddressObject[] | undefined): string {
  if (!value) return '';
  if (Array.isArray(value)) return value.map((item) => item.text).filter(Boolean).join(', ');
  return value.text || '';
}

function clampLimit(value: number | undefined): number {
  const n = Number(value ?? 10);
  if (!Number.isFinite(n)) return 10;
  return Math.min(25, Math.max(1, Math.round(n)));
}

/** Newest messages first, optionally filtered by a Gmail-style query. */
export async function searchMail(connector: ConnectorRecord, options: MailSearchOptions = {}): Promise<MailSummary[]> {
  if (!connector.config) throw new Error('email connector has no config');
  const cfg = connector.config;
  const limit = clampLimit(options.limit);
  const query = String(options.query ?? '').trim();
  return withMailbox(cfg, options.mailbox, async (client) => {
    const criteria = query
      ? isGmail(cfg)
        ? { gmraw: query }
        : { or: [{ subject: query }, { from: query }, { to: query }, { body: query }] }
      : { all: true };
    const found = await client.search(criteria, { uid: true });
    if (!found || !found.length) return [];
    // UIDs ascend with arrival, so the tail is the newest slice.
    const uids = found.slice(-limit);
    const rows: MailSummary[] = [];
    for await (const message of client.fetch(
      uids,
      { uid: true, envelope: true, flags: true, internalDate: true },
      { uid: true },
    )) {
      rows.push(summaryOf(message));
    }
    return rows.sort((a, b) => b.uid - a.uid);
  });
}

/** Read one message by UID, returning plain text and attachment names. */
export async function readMail(
  connector: ConnectorRecord,
  uid: number,
  mailbox?: string,
): Promise<MailBody> {
  if (!connector.config) throw new Error('email connector has no config');
  const id = Number(uid);
  if (!Number.isFinite(id) || id <= 0) throw new Error('a valid message uid is required');
  return withMailbox(connector.config, mailbox, async (client) => {
    const message = await client.fetchOne(
      id,
      { uid: true, envelope: true, flags: true, internalDate: true, source: true },
      { uid: true },
    );
    if (!message || !message.source) throw new Error(`message ${id} was not found`);
    const parsed = await simpleParser(message.source);
    const base = summaryOf(message);
    return {
      ...base,
      subject: parsed.subject?.trim() || base.subject,
      from: addressText(parsed.from) || base.from,
      to: addressText(parsed.to),
      cc: addressText(parsed.cc),
      date: iso(parsed.date ?? message.internalDate ?? message.envelope?.date),
      text: bodyText(parsed),
      attachments: (parsed.attachments ?? []).map((attachment) => ({
        filename: attachment.filename || 'attachment',
        size: attachment.size ?? 0,
        type: attachment.contentType ?? 'application/octet-stream',
      })),
    };
  });
}
