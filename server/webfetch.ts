/**
 * webfetch: one URL, turned into something a model can read. There is no
 * headless browser here — this is for pages, docs and raw files, not for
 * something that only renders after JavaScript runs.
 */

const UA = 'Typecode/2.0 (+https://ptype.app)';
const CAP = 400_000;

export type FetchFormat = 'markdown' | 'text' | 'html';

export interface FetchReply {
  ok: boolean;
  url: string;
  output: string;
  title?: string;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

/** Enough markdown to keep a page's shape: headings, lists, links, code, breaks. */
function toMarkdown(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, n, body) => `\n\n${'#'.repeat(Number(n))} ${strip(body).trim()}\n\n`)
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, body) => `\n- ${strip(body).trim()}`)
      .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_m, body) => `\n\n\`\`\`\n${strip(body).trim()}\n\`\`\`\n\n`)
      .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, body) => `\`${strip(body).trim()}\``)
      .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, body) => {
        const label = strip(body).trim();
        return label ? `[${label}](${href})` : '';
      })
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|tr|table|blockquote)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function strip(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ''));
}

export async function fetchUrl(url: string, format: FetchFormat = 'markdown'): Promise<FetchReply> {
  const target = (url || '').trim();
  if (!/^https?:\/\//i.test(target)) {
    return { ok: false, url: target, output: `only http(s) URLs can be fetched: ${target || '(none)'}` };
  }
  try {
    const res = await fetch(target, {
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5' },
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    const raw = (await res.text()).slice(0, CAP);
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)?.[1]?.trim();
    const body =
      format === 'html'
        ? raw
        : format === 'text' || type.includes('text/plain') || type.includes('json')
          ? strip(raw)
          : toMarkdown(raw);
    const head = `${res.status} ${res.statusText} · ${type || 'unknown type'} · ${target}${title ? `\n${title}` : ''}`;
    if (!res.ok) return { ok: false, url: target, output: `${head}\n\n${body.slice(0, 4000)}` };
    return { ok: true, url: target, title, output: `${head}\n\n${body}` };
  } catch (err) {
    return { ok: false, url: target, output: `${target}: ${(err as Error).message}` };
  }
}
