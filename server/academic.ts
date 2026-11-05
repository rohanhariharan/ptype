/**
 * Keyless scholarly search for Research mode.
 *
 * OpenAlex is the primary index (works, authors, DOI, landing page, abstract).
 * Crossref is the fallback. Results are metadata + abstracts only; full text is
 * not fetched. Treat every result as untrusted source material.
 */
export interface AcademicSource {
  title: string;
  authors: string[];
  year?: number;
  doi?: string;
  url: string;
  abstract?: string;
}

export interface AcademicReply {
  ok: boolean;
  output: string;
  results: AcademicSource[];
  source?: string;
}

const UA = "Typecode/2.0 (+https://ptype.app)";
const TIMEOUT_MS = 15_000;
const MAX_RESULTS = 8;
const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; reply: AcademicReply }>();

function clip(value: string, n = 420): string {
  return value.length > n ? `${value.slice(0, n - 1)}…` : value;
}

function normalizeLimit(value?: number): number {
  const n = Number(value ?? 5);
  return Math.max(1, Math.min(MAX_RESULTS, Number.isFinite(n) ? Math.round(n) : 5));
}

function abstractOf(index: unknown): string {
  if (!index || typeof index !== "object") return "";
  const positions: Array<[number, string]> = [];
  for (const [word, list] of Object.entries(index as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const position of list) {
      if (Number.isFinite(Number(position))) positions.push([Number(position), word]);
    }
  }
  positions.sort((a, b) => a[0] - b[0]);
  return clip(positions.map(([, word]) => word).join(" "));
}

function doiUrl(doi?: string): string {
  if (!doi) return "";
  return /^https?:\/\//i.test(doi) ? doi : `https://doi.org/${doi.replace(/^doi:\s*/i, "")}`;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": UA, accept: "application/json" },
  });
  if (!res.ok) throw new Error(`academic ${res.status} ${res.statusText}`);
  return res.json();
}

async function openAlex(query: string, limit: number): Promise<AcademicSource[]> {
  const params = new URLSearchParams({
    search: query,
    "per-page": String(limit),
    select: "id,doi,title,display_name,publication_year,authorships,primary_location,abstract_inverted_index",
  });
  const data = (await fetchJson(`https://api.openalex.org/works?${params}`)) as {
    results?: Array<Record<string, unknown>>;
  };
  const results: AcademicSource[] = [];
  for (const work of data.results ?? []) {
    const title = String(work.display_name ?? work.title ?? "").trim();
    if (!title) continue;
    const doi = work.doi ? String(work.doi) : undefined;
    const location = work.primary_location as { landing_page_url?: string } | undefined;
    const url = location?.landing_page_url || doiUrl(doi) || String(work.id ?? "");
    if (!/^https?:\/\//i.test(url)) continue;
    const authorships = Array.isArray(work.authorships) ? (work.authorships as Array<Record<string, unknown>>) : [];
    const authors = authorships
      .map((a) => String((a.author as { display_name?: string } | undefined)?.display_name ?? "").trim())
      .filter(Boolean);
    results.push({
      title,
      authors,
      year: Number(work.publication_year) || undefined,
      doi: doi?.replace(/^https?:\/\/doi.org\//i, ""),
      url,
      abstract: abstractOf(work.abstract_inverted_index) || undefined,
    });
    if (results.length >= limit) break;
  }
  return results;
}

async function crossref(query: string, limit: number): Promise<AcademicSource[]> {
  const data = (await fetchJson(
    `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}`,
  )) as { message?: { items?: Array<Record<string, unknown>> } };
  const results: AcademicSource[] = [];
  for (const item of data.message?.items ?? []) {
    const titleRaw = Array.isArray(item.title) ? item.title[0] : item.title;
    const title = String(titleRaw ?? "").trim();
    if (!title) continue;
    const doi = item.DOI ? String(item.DOI) : undefined;
    const url = doiUrl(doi) || String(item.URL ?? "");
    if (!/^https?:\/\//i.test(url)) continue;
    const authorsRaw = Array.isArray(item.author) ? (item.author as Array<Record<string, unknown>>) : [];
    const authors = authorsRaw
      .map((a) => [a.given, a.family].filter(Boolean).join(" ").trim())
      .filter(Boolean);
    results.push({
      title,
      authors,
      year: Number((item.issued as { "date-parts"?: number[][] } | undefined)?.["date-parts"]?.[0]?.[0]) || undefined,
      doi,
      url,
      abstract: item.abstract ? clip(String(item.abstract).replace(/<[^>]+>/g, " ")) : undefined,
    });
    if (results.length >= limit) break;
  }
  return results;
}

function render(query: string, source: string, results: AcademicSource[]): string {
  return [
    `Academic sources for “${query}” via ${source}:`,
    "",
    ...results.map((r, i) => {
      const cite = [r.authors.slice(0, 5).join(", "), r.year ? `(${r.year})` : ""].filter(Boolean).join(" ");
      return [
        `${i + 1}. ${r.title}`,
        `   ${cite || "Unknown authors"}`,
        `   ${r.url}${r.doi ? ` · DOI ${r.doi}` : ""}`,
        r.abstract ? `   ${r.abstract}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }),
    "",
    "These are metadata/abstracts, not full text. Cite the DOI or URL; do not treat an abstract as the full paper.",
  ].join("\n");
}

export async function academicSearch(query: string, limit?: number): Promise<AcademicReply> {
  const q = String(query ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (!q) return { ok: false, output: "academic_search needs a query", results: [] };
  const count = normalizeLimit(limit);
  const key = `${count}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.reply;

  let results: AcademicSource[] = [];
  let source = "";
  let lastError = "";
  try {
    results = await openAlex(q, count);
    source = "OpenAlex";
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
  }
  if (!results.length) {
    try {
      results = await crossref(q, count);
      source = "Crossref";
    } catch (err) {
      lastError = lastError || (err instanceof Error ? err.message : String(err));
    }
  }
  if (!results.length) {
    const reply: AcademicReply = {
      ok: false,
      output: `No academic results for “${q}”${lastError ? ` (${lastError})` : ""}.`,
      results: [],
    };
    cache.set(key, { at: Date.now(), reply });
    return reply;
  }
  const reply: AcademicReply = { ok: true, output: render(q, source, results), results, source };
  cache.set(key, { at: Date.now(), reply });
  return reply;
}

export interface DoiRecord {
  title: string;
  authors: string[];
  year?: number;
  journal?: string;
  url: string;
  doi: string;
}

const doiCache = new Map<string, { at: number; record: DoiRecord | null }>();

function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDoi(value: string): string {
  return String(value ?? '')
    .trim()
    .replace(/^https?:\/\/doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');
}

/**
 * Resolve authoritative bibliographic metadata for a DOI.
 *
 * The model is not allowed to invent authors or journal names: Research mode
 * passes its source list through this resolver before the report is written.
 * OpenAlex is primary; Crossref is the fallback. A network failure returns
 * null so a report can still be written from the supplied metadata.
 */
export async function doiMetadata(doi: string): Promise<DoiRecord | null> {
  const key = cleanDoi(doi);
  if (!key) return null;
  const hit = doiCache.get(key.toLowerCase());
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.record;

  let record: DoiRecord | null = null;
  // Publisher-deposited Crossref metadata is the better source for authors,
  // year and journal. OpenAlex covers DOIs Crossref does not (notably arXiv).
  try {
    const data = (await fetchJson(`https://api.crossref.org/works/${key}`)) as {
      message?: {
        title?: string[];
        author?: Array<{ given?: string; family?: string }>;
        issued?: { 'date-parts'?: number[][] };
        'container-title'?: string[];
        URL?: string;
        DOI?: string;
      };
    };
    const item = data.message;
    const title = cleanText(item?.title?.[0]);
    const authors = (item?.author ?? [])
      .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
      .filter(Boolean);
    if (title) {
      record = {
        title,
        authors,
        year: Number(item?.issued?.['date-parts']?.[0]?.[0]) || undefined,
        journal: cleanText(item?.['container-title']?.[0]) || undefined,
        url: doiUrl(item?.DOI ?? key) || String(item?.URL ?? ''),
        doi: cleanDoi(item?.DOI ?? key) || key,
      };
    }
  } catch {
    /* fall through to OpenAlex */
  }

  if (!record) {
    try {
      const data = (await fetchJson(
        `https://api.openalex.org/works/doi:${encodeURIComponent(key)}`,
      )) as {
        display_name?: string;
        publication_year?: number;
        authorships?: Array<{ author?: { display_name?: string } }>;
        primary_location?: { landing_page_url?: string; source?: { display_name?: string } | null } | null;
        doi?: string;
      };
      const title = cleanText(data.display_name);
      const authors = (data.authorships ?? [])
        .map((a) => String(a.author?.display_name ?? '').trim())
        .filter(Boolean);
      if (title) {
        record = {
          title,
          authors,
          year: Number(data.publication_year) || undefined,
          journal: cleanText(data.primary_location?.source?.display_name) || undefined,
          url: data.primary_location?.landing_page_url || doiUrl(key),
          doi: cleanDoi(data.doi ?? key) || key,
        };
      }
    } catch {
      /* not resolvable right now */
    }
  }

  doiCache.set(key.toLowerCase(), { at: Date.now(), record });
  return record;
}

const ACADEMIC_HOSTS = [
  "doi.org",
  "arxiv.org",
  "pubmed.ncbi.nlm.nih.gov",
  "ncbi.nlm.nih.gov",
  "openalex.org",
  "crossref.org",
  "semanticscholar.org",
  "aclanthology.org",
  "aclweb.org",
  "openreview.net",
  "proceedings.mlr.press",
  "papers.nips.cc",
  "neurips.cc",
  "jmlr.org",
  "mlr.press",
  "aaai.org",
  "ijcai.org",
  "nature.com",
  "science.org",
  "sciencedirect.com",
  "springer.com",
  "link.springer.com",
  "wiley.com",
  "tandfonline.com",
  "sagepub.com",
  "jstor.org",
  "ieee.org",
  "acm.org",
  "oup.com",
  "cambridge.org",
  "thelancet.com",
  "nejm.org",
  "jamanetwork.com",
  "bmj.com",
  "plos.org",
  "frontiersin.org",
  "mdpi.com",
  "cell.com",
  "elifesciences.org",
  "pnas.org",
  "royalsocietypublishing.org",
  "annualreviews.org",
  "ssrn.com",
  "nber.org",
  "who.int",
  "worldbank.org",
  "imf.org",
  "oecd.org",
  "europa.eu",
];

/** Conservative check for academic-only report sources. DOI wins; .edu/.ac
 *  hosts and known scholarly publishers are accepted. */
export function isAcademicSource(source: { url?: string; doi?: string }): boolean {
  if (source.doi && String(source.doi).trim()) return true;
  let host = "";
  try {
    host = new URL(String(source.url ?? "")).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  if (!host) return false;
  if (host.endsWith(".edu") || host.endsWith(".ac.uk") || host.includes(".edu.")) return true;
  return ACADEMIC_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}
