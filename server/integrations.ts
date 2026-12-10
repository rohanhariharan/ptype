/**
 * Report export integrations.
 *
 * Obsidian is a local write into a configured vault. Notion is an HTTPS
 * request using an internal integration token; the token stays in the local
 * ledger and is never returned to the surface.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import * as files from './files';
import type { Store } from './store';

const OBSIDIAN_KEY = 'integrations.obsidian';
const NOTION_KEY = 'integrations.notion';

interface ObsidianStored {
  vaultPath: string;
  folder: string;
  enabled: boolean;
}

interface NotionStored {
  token: string;
  parentPageId: string;
  enabled: boolean;
}

export interface IntegrationsView {
  obsidian: ObsidianStored;
  notion: {
    parentPageId: string;
    enabled: boolean;
    hasToken: boolean;
  };
}

export interface IntegrationExport {
  ok: boolean;
  target: 'obsidian' | 'notion';
  message: string;
  path?: string;
  url?: string;
}

export interface IntegrationsInput {
  obsidian?: Partial<ObsidianStored>;
  notion?: Partial<NotionStored> & { clearToken?: boolean };
}

function readJson<T>(store: Store, key: string, fallback: T): T {
  try {
    const raw = store.getSetting(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as T) };
  } catch {
    return fallback;
  }
}

function storedObsidian(store: Store): ObsidianStored {
  return readJson(store, OBSIDIAN_KEY, { vaultPath: '', folder: 'proto Engine', enabled: false });
}

function storedNotion(store: Store): NotionStored {
  return readJson(store, NOTION_KEY, { token: '', parentPageId: '', enabled: false });
}

export function getIntegrations(store: Store): IntegrationsView {
  const obsidian = storedObsidian(store);
  const notion = storedNotion(store);
  return {
    obsidian,
    notion: {
      parentPageId: notion.parentPageId,
      enabled: notion.enabled,
      hasToken: !!notion.token,
    },
  };
}

function cleanFolder(value: unknown): string {
  return String(value ?? '')
    .split(/[\\/]+/)
    .map((part) => part.trim())
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

function notionPageId(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const hex = raw.replace(/-/g, '').match(/[0-9a-f]{32}/i)?.[0];
  if (!hex) return raw;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function saveIntegrations(store: Store, input: IntegrationsInput): IntegrationsView {
  const prevObsidian = storedObsidian(store);
  const prevNotion = storedNotion(store);
  const obsidian: ObsidianStored = {
    vaultPath: String(input.obsidian?.vaultPath ?? prevObsidian.vaultPath).trim(),
    folder: cleanFolder(input.obsidian?.folder ?? prevObsidian.folder) || 'proto Engine',
    enabled: input.obsidian?.enabled ?? prevObsidian.enabled,
  };
  const notion: NotionStored = {
    token: input.notion?.clearToken
      ? ''
      : input.notion?.token !== undefined
        ? String(input.notion.token).trim()
        : prevNotion.token,
    parentPageId: notionPageId(input.notion?.parentPageId ?? prevNotion.parentPageId),
    enabled: input.notion?.enabled ?? prevNotion.enabled,
  };
  store.putSetting(OBSIDIAN_KEY, JSON.stringify(obsidian));
  store.putSetting(NOTION_KEY, JSON.stringify(notion));
  return getIntegrations(store);
}

function readReport(input: string): { path: string; content: string; title: string } {
  const resolved = files.resolvePath(input);
  if (!existsSync(resolved.path) || !statSync(resolved.path).isFile()) {
    throw new Error(`report not found: ${input}`);
  }
  if (extname(resolved.path).toLowerCase() !== '.md') {
    throw new Error('only .md reports can be exported');
  }
  const content = readFileSync(resolved.path, 'utf8');
  if (Buffer.byteLength(content, 'utf8') > 4_000_000) throw new Error('report is larger than 4 MB');
  const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const title = (heading || basename(resolved.path, extname(resolved.path))).slice(0, 2000);
  return { path: resolved.path, content, title };
}

function exportObsidian(store: Store, path: string, content: string): IntegrationExport {
  const cfg = storedObsidian(store);
  if (!cfg.enabled) throw new Error('Obsidian export is off — enable it in Settings → Integrations');
  if (!cfg.vaultPath) throw new Error('Obsidian vault path is not set');
  const vault = files.resolvePath(cfg.vaultPath);
  if (!existsSync(vault.path) || !statSync(vault.path).isDirectory()) {
    throw new Error(`Obsidian vault not found: ${cfg.vaultPath}`);
  }
  const target = join(vault.path, cfg.folder, basename(path));
  const r = files.writeFile(target, content);
  if (!r.ok) throw new Error(r.output);
  return {
    ok: true,
    target: 'obsidian',
    message: `Saved to Obsidian: ${r.path}`,
    path: r.path,
  };
}

type Rich = { type: 'text'; text: { content: string } };
type Block = Record<string, unknown>;

function richText(text: string): Rich[] {
  const chunks: Rich[] = [];
  for (let i = 0; i < text.length; i += 2000) {
    chunks.push({ type: 'text', text: { content: text.slice(i, i + 2000) } });
  }
  return chunks.length ? chunks : [{ type: 'text', text: { content: '' } }];
}

function textBlock(type: 'paragraph' | 'heading_1' | 'heading_2' | 'heading_3' | 'quote' | 'bulleted_list_item' | 'numbered_list_item', text: string): Block {
  return { object: 'block', type, [type]: { rich_text: richText(text) } };
}

function codeBlock(text: string, language: string): Block {
  return { object: 'block', type: 'code', code: { rich_text: richText(text), language } };
}

const NOTION_LANGS: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  py: 'python',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  md: 'markdown',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  html: 'html',
  css: 'css',
  sql: 'sql',
  go: 'go',
  rust: 'rust',
  java: 'java',
};

function markdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let code: string[] | null = null;
  let codeLang = 'plain text';

  const flush = () => {
    if (!paragraph.length) return;
    blocks.push(textBlock('paragraph', paragraph.join(' ').trim()));
    paragraph = [];
  };

  for (const line of lines) {
    if (code) {
      if (/^```/.test(line)) {
        blocks.push(codeBlock(code.join('\n'), codeLang));
        code = null;
      } else {
        code.push(line);
      }
      continue;
    }
    if (/^```/.test(line)) {
      flush();
      code = [];
      codeLang = NOTION_LANGS[line.replace(/^```/, '').trim().toLowerCase()] || 'plain text';
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const type = heading[1].length === 1 ? 'heading_1' : heading[1].length === 2 ? 'heading_2' : 'heading_3';
      blocks.push(textBlock(type, heading[2].trim()));
      continue;
    }
    if (/^-{3,}$/.test(line.trim())) {
      flush();
      blocks.push({ object: 'block', type: 'divider', divider: {} });
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flush();
      blocks.push(textBlock('quote', quote[1].trim()));
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      flush();
      blocks.push(textBlock('bulleted_list_item', bullet[1].trim()));
      continue;
    }
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    if (numbered) {
      flush();
      blocks.push(textBlock('numbered_list_item', numbered[1].trim()));
      continue;
    }
    paragraph.push(line.trim());
  }
  if (code) blocks.push(codeBlock(code.join('\n'), codeLang));
  flush();
  return blocks.length ? blocks : [textBlock('paragraph', '(empty report)')];
}

async function notionFetch(token: string, path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(`https://api.notion.com${path}`, {
    ...init,
    signal: AbortSignal.timeout(25_000),
    headers: {
      authorization: `Bearer ${token}`,
      'notion-version': '2022-06-28',
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const detail =
      (data.message as string | undefined) ||
      (data.code as string | undefined) ||
      `${res.status} ${res.statusText}`;
    throw new Error(`Notion: ${detail}`);
  }
  return data;
}

async function exportNotion(store: Store, content: string, title: string): Promise<IntegrationExport> {
  const cfg = storedNotion(store);
  if (!cfg.enabled) throw new Error('Notion export is off — enable it in Settings → Integrations');
  if (!cfg.token) throw new Error('Notion token is not set');
  if (!cfg.parentPageId) throw new Error('Notion parent page ID is not set');

  const blocks = markdownBlocks(content);
  const page = await notionFetch(cfg.token, '/v1/pages', {
    method: 'POST',
    body: JSON.stringify({
      parent: { page_id: cfg.parentPageId },
      properties: { title: { title: [{ type: 'text', text: { content: title } }] } },
      children: blocks.slice(0, 100),
    }),
  });
  const id = String(page.id ?? '');
  if (!id) throw new Error('Notion created no page id');
  for (let i = 100; i < blocks.length; i += 100) {
    await notionFetch(cfg.token, `/v1/blocks/${id}/children`, {
      method: 'PATCH',
      body: JSON.stringify({ children: blocks.slice(i, i + 100) }),
    });
  }
  return {
    ok: true,
    target: 'notion',
    message: 'Created a Notion page.',
    url: `https://www.notion.so/${id.replace(/-/g, '')}`,
  };
}

export async function exportReport(
  store: Store,
  input: { target?: string; path?: string; title?: string },
): Promise<IntegrationExport> {
  const target = input.target === 'notion' ? 'notion' : input.target === 'obsidian' ? 'obsidian' : null;
  if (!target) return { ok: false, target: 'obsidian', message: 'target must be obsidian or notion' };
  try {
    const path = String(input.path ?? '').trim();
    if (!path) throw new Error('report path required');
    const report = readReport(path);
    return target === 'obsidian'
      ? exportObsidian(store, report.path, report.content)
      : await exportNotion(store, report.content, String(input.title ?? report.title).trim() || report.title);
  } catch (err) {
    return {
      ok: false,
      target,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
