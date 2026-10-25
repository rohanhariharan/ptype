import { api } from "../lib/api";
import type { RagResult } from "../lib/types";

/** Citations under a RAG answer. Click reveals the source file in Finder. */
export default function RagSources({
  sources,
  detailed = false,
  title = "Sources",
}: {
  sources: RagResult[];
  detailed?: boolean;
  title?: string;
}) {
  if (!sources.length) return null;
  return (
    <div className={`rag-sources${detailed ? " detailed" : ""}`}>
      <div className="rag-sources-head">{title}</div>
      <div className="rag-sources-list">
        {sources.map((source, i) => (
          <button
            className="rag-source"
            key={source.chunkId}
            onClick={() => void api.revealPath(source.path).catch(() => {})}
            title={`Reveal ${source.path} in Finder`}
          >
            <span className="rag-cite">[{i + 1}]</span>
            <span className="rag-source-main">
              <span className="rag-source-project">{source.project}</span>
              <span className="rag-source-path mono">
                {source.rel}:{source.start}-{source.end}
              </span>
              {detailed ? <span className="rag-source-snippet">{source.text.trim().slice(0, 280)}</span> : null}
            </span>
            <span className="rag-source-score">{source.score.toFixed(2)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
