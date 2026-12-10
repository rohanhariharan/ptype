/**
 * Per-chat action ledger: what the agent has actually done in this
 * conversation, carried across turns.
 *
 * The transcript is prose only. A turn's tool results live in that turn's
 * history and die with it, so the next request starts from the system prompt
 * plus the words on screen. Two symptoms follow from that, and they are the
 * same bug: an agent told "carry on" re-reads files it already read, and the
 * context meter falls back to the size of the system prompt at every turn.
 *
 * One line per completed action, appended as it lands, is enough to fix both —
 * the model can see its own work and the window starts where the last one
 * ended. TSV so it stays human-readable and a shell script can append to it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function ledgerDir(): string {
  return process.env.PTYPE_LEDGER_DIR?.trim() || join(homedir(), '.config', 'ptype', 'chat-ledger');
}

function safe(id: string): string {
  return (id || 'default').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

export function chatLedgerPath(chat: string): string {
  return join(ledgerDir(), `${safe(chat)}.tsv`);
}

const clean = (value: string) => String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim();

/** Record one completed action. Silent on failure: a ledger that cannot be
 *  written must never break the turn it is describing. */
export function appendChatStep(chat: string, line: string): void {
  const text = clean(line);
  if (!chat || !text) return;
  try {
    mkdirSync(ledgerDir(), { recursive: true });
    const path = chatLedgerPath(chat);
    const body = existsSync(path) ? readFileSync(path, 'utf8') : '';
    writeFileSync(path, `${body}${Date.now()}\t${text.slice(0, 300)}\n`, 'utf8');
  } catch {
    /* leave it */
  }
}

/** Every step this chat has taken, oldest first. No cap: the window is the
 *  only bound, so a long conversation keeps its whole history. */
export function readChatSteps(chat: string): string[] {
  const path = chatLedgerPath(chat);
  if (!chat || !existsSync(path)) return [];
  let lines: string[];
  try {
    lines = readFileSync(path, 'utf8').split('\n');
  } catch {
    return [];
  }

  const steps: string[] = [];
  for (const line of lines) {
    const text = clean(line.split('\t').slice(1).join(' '));
    if (text) steps.push(text);
  }

  return steps;
}

export function clearChatSteps(chat: string): void {
  try {
    const path = chatLedgerPath(chat);
    if (existsSync(path)) writeFileSync(path, '', 'utf8');
  } catch {
    /* leave it */
  }
}
