import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { RagResult, RagStatus } from "../lib/types";
import RagSources from "../components/RagSources";

/** The Search surface: one squircular field over the real project files, one
 *  reindex button, and passages underneath. RAG synthesis lives in Talk. */
export default function Search() {
  const [status, setStatus] = useState<RagStatus | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RagResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoIndexed = useRef(false);
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api.ragStatus();
      setStatus(next);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, []);

  const reindex = useCallback(async () => {
    setError(null);
    try {
      const out = await api.ragIndex();
      setStatus(out.status);
      window.dispatchEvent(new Event("typecode:rag-index"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load().then((next) => {
      if (!next || autoIndexed.current) return;
      autoIndexed.current = true;
      if (next.chunks === 0 && !next.progress.running) void reindex();
    });
  }, [load, reindex]);

  useEffect(() => {
    if (!status?.progress.running) return;
    const t = window.setInterval(() => void load(), 900);
    return () => window.clearInterval(t);
  }, [status?.progress.running, load]);

  useEffect(() => () => abort.current?.abort(), []);

  async function search() {
    const q = query.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    setResults([]);
    abort.current = new AbortController();
    try {
      const out = await api.ragQuery(q, 12);
      setResults(out.results);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
    }
  }

  const indexing = status?.progress.running ?? false;
  const emptyIndex = status !== null && status.chunks === 0 && !indexing;

  return (
    <div className="search-page">
      <div className="search-top">
        <div className="search-bar">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void search();
            }}
            placeholder={emptyIndex ? "Reindex project files to search…" : "Search project files…"}
            disabled={busy}
            aria-label="Search project files"
          />
          <button className="search-bar-go" onClick={() => void search()} disabled={!query.trim() || busy} aria-label="Search">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
        <button className="search-reindex" onClick={() => void reindex()} disabled={indexing || busy}>
          {indexing ? "indexing…" : "Reindex"}
        </button>
      </div>

      {error ? <div className="rag-error search-error">{error}</div> : null}

      {emptyIndex ? (
        <div className="search-hint">
          No index yet. Reindex the project workspaces to make their files searchable.
        </div>
      ) : null}

      {results.length ? (
        <div className="search-results">
          <div className="search-results-head">
            <span>{results.length} passages</span>
            <span>{status?.embedded ? "semantic + keyword" : "keyword only"}</span>
          </div>
          <RagSources sources={results} detailed title="Passages" />
        </div>
      ) : query.trim() && !busy && !error && !emptyIndex ? (
        <div className="search-hint">No passages matched. Try another phrase or reindex.</div>
      ) : null}
    </div>
  );
}
