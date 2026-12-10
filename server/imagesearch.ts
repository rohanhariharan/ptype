/**
 * Pictures from the web, for the agent.
 *
 * There is no image API here on purpose: the search side is the same keyless
 * DuckDuckGo/Bing path web_search already uses, and the images themselves are
 * pulled out of the pages those results point at. Every card carries the page
 * it came from, because an image without a source is not a citation.
 */
import { webSearch } from './websearch';

export interface ImageCard {
  /** The image file itself. */
  image: string;
  /** What it is: og:title, else the alt text, else the page title. */
  title: string;
  /** A sentence of context, from og:description or the page's description. */
  description: string;
  /** The page the image was found on — the citation. */
  source: string;
}

export interface ImageSearchReply {
  ok: boolean;
  output: string;
  images: ImageCard[];
}

const UA = 'ptype/2.0 (+https://ptype.app)';
const TIMEOUT_MS = 12_000;
const MAX_PAGES = 4;

function decode(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
}

function strip(value: string): string {
  return decode(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function absolute(src: string, base: string): string | null {
  try {
    const url = new URL(decode(src.trim()), base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    // tracking params make the same picture look like two
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|source$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

/** The same image at 250px and 960px is one image. */
function identity(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname
      .replace(/\/\d{2,4}px-/, '/')
      .replace(/\/(?:thumb|small|medium|large)\//i, '/');
    return u.host + path;
  } catch {
    return url;
  }
}

/** Icons, spacers and trackers are not pictures of anything. */
function isNoise(src: string): boolean {
  const s = src.toLowerCase();
  if (s.startsWith('data:')) return true;
  if (/\.(svg|ico)(\?|$)/.test(s)) return true;
  if (/(sprite|spacer|blank|pixel|tracker|1x1|transparent|avatar-default)/.test(s)) return true;
  if (/(doubleclick|google-analytics|googletagmanager|facebook\.com\/tr)/.test(s)) return true;
  // 32px-wide thumbnails from image CDNs are almost always icons
  if (/[?&](w|width)=([1-9]|[1-4]\d)(&|$)/.test(s)) return true;
  return false;
}

function meta(html: string, patterns: RegExp[]): string {
  for (const re of patterns) {
    const m = re.exec(html);
    if (m && m[1]) {
      const value = strip(m[1]);
      if (value) return value;
    }
  }
  return '';
}

/** Pull the candidate pictures out of one page. */
export function imagesFromHtml(html: string, pageUrl: string): ImageCard[] {
  const title =
    meta(html, [
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i,
      /<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']*)["']/i,
      /<title[^>]*>([\s\S]*?)<\/title>/i,
    ]) || pageUrl;

  const description = meta(html, [
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i,
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
    /<meta[^>]+name=["']twitter:description["'][^>]+content=["']([^"']*)["']/i,
  ]);

  const cards: ImageCard[] = [];
  const seen = new Set<string>();

  const push = (src: string, alt: string) => {
    const abs = absolute(src, pageUrl);
    if (!abs || isNoise(abs)) return;
    const key = identity(abs);
    if (seen.has(key)) return;
    seen.add(key);
    cards.push({
      image: abs,
      title: (alt || title).slice(0, 120),
      description: description.slice(0, 220),
      source: pageUrl,
    });
  };

  // the page's own choice of picture comes first
  for (const m of html.matchAll(
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]+content=["']([^"']+)["']/gi,
  )) {
    push(m[1], '');
  }

  // then real images in the body, biggest first is not knowable here — order wins
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src =
      /<img[^>]+src=["']([^"']+)["']/i.exec(tag)?.[1] ??
      /<img[^>]+data-src=["']([^"']+)["']/i.exec(tag)?.[1] ??
      '';
    const alt = strip(/<img[^>]+alt=["']([^"']*)["']/i.exec(tag)?.[1] ?? '');
    const w = Number(/<img[^>]+width=["']?(\d+)/i.exec(tag)?.[1] ?? 0);
    const h = Number(/<img[^>]+height=["']?(\d+)/i.exec(tag)?.[1] ?? 0);
    if ((w && w < 200) || (h && h < 150)) continue;
    if (src) push(src, alt);
    if (cards.length >= 8) break;
  }

  return cards;
}

async function fetchPage(url: string): Promise<string> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' },
      redirect: 'follow',
    });
    if (!res.ok) return '';
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/html|application\/xhtml/.test(type)) return '';
    const text = await res.text();
    return text.length > 3_000_000 ? text.slice(0, 3_000_000) : text;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

/** Images from one page you already know about. */
export async function imagesFromPage(pageUrl: string, limit = 6): Promise<ImageCard[]> {
  const html = await fetchPage(pageUrl);
  if (!html) return [];
  return imagesFromHtml(html, pageUrl).slice(0, Math.max(1, Math.min(8, limit)));
}

/** Search, then walk the top results for pictures. */
export async function imageSearch(query: string, limit = 6): Promise<ImageSearchReply> {
  const q = query.trim();
  if (!q) return { ok: false, output: 'needs a query', images: [] };

  const search = await webSearch(q, MAX_PAGES);
  if (!search.ok || !search.results.length) {
    return { ok: false, output: search.output || `nothing found for “${q}”`, images: [] };
  }

  const pages = search.results.slice(0, MAX_PAGES).map((r) => r.url);
  const html = await Promise.all(pages.map((p) => fetchPage(p)));

  const images: ImageCard[] = [];
  const seen = new Set<string>();
  html.forEach((doc, i) => {
    if (!doc) return;
    for (const card of imagesFromHtml(doc, pages[i])) {
      const key = identity(card.image);
      if (seen.has(key)) continue;
      seen.add(key);
      images.push(card);
    }
  });

  const picked = images.slice(0, Math.max(1, Math.min(8, limit)));
  return {
    ok: picked.length > 0,
    output: picked.length
      ? `${picked.length} image${picked.length === 1 ? '' : 's'} from ${pages.length} page${pages.length === 1 ? '' : 's'}`
      : `no usable images found for “${q}”`,
    images: picked,
  };
}
