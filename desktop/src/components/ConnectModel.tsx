import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Config, ModelsResp } from "../lib/types";

/** First-run (and on-demand) model setup: choose where Pip's brain runs.
 *  Ollama is one option among three — never a requirement. */

type Kind = "ollama" | "openai" | "anthropic";

const OPTIONS: Array<{ kind: Kind; name: string; blurb: string; url: string; model: string; needsKey: boolean }> = [
  {
    kind: "ollama",
    name: "Local",
    blurb: "Runs on this machine with Ollama. Private, free, nothing leaves the box.",
    url: "http://localhost:11434",
    model: "llama3.2",
    needsKey: false,
  },
  {
    kind: "openai",
    name: "OpenAI-compatible",
    blurb: "Any OpenAI-style API — OpenAI, OpenRouter, Groq, a local gateway.",
    url: "https://api.openai.com",
    model: "gpt-4o-mini",
    needsKey: true,
  },
  {
    kind: "anthropic",
    name: "Anthropic",
    blurb: "Claude, directly. Strong at long, careful work.",
    url: "https://api.anthropic.com",
    model: "claude-sonnet-4-5",
    needsKey: true,
  },
];

const OPENROUTER = "https://openrouter.ai/api";

/** OpenRouter is OpenAI-compatible and its free tier needs one free, no-card
 *  key. The model IDs rotate, so Auto is the stable choice. */
const FREE_MODELS = [
  { name: "Auto · free router", model: "openrouter/free", meta: "200K · picks a live free model" },
  { name: "Nemotron 3 Ultra", model: "nvidia/nemotron-3-ultra-550b-a55b:free", meta: "1M · deep work" },
  { name: "Laguna S 2.1", model: "poolside/laguna-s-2.1:free", meta: "262K · coding" },
  { name: "Qwen3.8 27B", model: "qwen/qwen3.8-27b:free", meta: "262K · general" },
];

export default function ConnectModel({
  config,
  models,
  onSaved,
  onClose,
}: {
  config: Config | null;
  models: ModelsResp | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const current = (models?.provider.kind ?? config?.kind ?? "ollama") as Kind;
  const [kind, setKind] = useState<Kind>(current);
  const [url, setUrl] = useState(models?.provider.url || config?.url || OPTIONS[0].url);
  const [model, setModel] = useState(models?.provider.model || config?.model || OPTIONS[0].model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const opt = OPTIONS.find((o) => o.kind === kind) ?? OPTIONS[0];
  const storedKey = !!models?.provider.apiKey && models.provider.url === url;
  const endpointName = url === OPENROUTER ? "OpenRouter · free" : opt.name;
  const keyNeeded = opt.needsKey && !apiKey && !storedKey;

  function pick(k: Kind) {
    const o = OPTIONS.find((x) => x.kind === k) ?? OPTIONS[0];
    setKind(k);
    setUrl(o.url);
    setModel(o.model);
    setApiKey("");
    setNote(null);
    setOk(null);
  }

  function pickFree(f: (typeof FREE_MODELS)[number]) {
    setKind("openai");
    setUrl(OPENROUTER);
    setModel(f.model);
    setApiKey("");
    setNote(null);
    setOk(null);
  }

  async function save() {
    setBusy(true);
    setNote(null);
    setOk(null);
    try {
      await api.setProvider({ kind, url, model, apiKey: apiKey || undefined });
      // Ask the model for one short reply. A public model list is not a test:
      // OpenRouter lists models without a key, so this must make a real call.
      const t = await api.testModel();
      setApiKey("");
      setOk(true);
      setNote(`connected — ${t.model} replied in ${t.ms} ms`);
    } catch (e) {
      setOk(false);
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      onSaved();
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Connect a model</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="modal-body">
          <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>
            Pip needs a model to think with. Local is the default: Ollama on this machine, private
            and free. If you would rather not run one, a hosted model works too.
          </p>

          <div className="grid-3">
            {OPTIONS.map((o) => (
              <button key={o.kind} className={`conn-card${kind === o.kind ? " on" : ""}`} onClick={() => pick(o.kind)}>
                <span className="conn-name">{o.name}</span>
                <span className="conn-blurb">{o.blurb}</span>
              </button>
            ))}
          </div>

          <div className="free-block">
            <div className="free-head">
              <span className="kicker">Hosted · free tier (optional)</span>
              <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">
                get a free key ↗
              </a>
            </div>
            <div className="free-grid">
              {FREE_MODELS.map((f) => (
                <button
                  key={f.model}
                  type="button"
                  className={`free-card${kind === "openai" && url === OPENROUTER && model === f.model ? " on" : ""}`}
                  onClick={() => pickFree(f)}
                >
                  <span className="free-name">{f.name}</span>
                  <span className="free-meta">{f.meta}</span>
                </button>
              ))}
            </div>
            <div className="set-note">
              For machines without a local model. OpenRouter’s free tier needs no card; one free key
              opens all of them, the lineup rotates, so <b>Auto</b> is the safe pick. Prompts go to
              OpenRouter, not to us.
            </div>
          </div>

          <div className="hr" />

          <div className="set-block">
            <span className="kicker">{endpointName}</span>
            <div className="set-row">
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 220, fontSize: 12.5 }}
                placeholder="base url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                aria-label="base url"
              />
              <input
                className="input mono"
                style={{ flex: 1, minWidth: 240, fontSize: 12.5 }}
                placeholder="model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                aria-label="model"
              />
            </div>
            {opt.needsKey ? (
              <>
                <div className="set-row">
                  <input
                    className="input"
                    type="password"
                    style={{ flex: 1, minWidth: 220 }}
                    placeholder={url === OPENROUTER ? "OpenRouter API key" : "api key"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    aria-label="api key"
                  />
                </div>
                {storedKey ? <div className="set-note">A key is already stored for this endpoint.</div> : null}
              </>
            ) : (
              <div className="set-note">
                Needs <span className="mono">ollama serve</span> running locally —{" "}
                <span className="mono">ollama pull {model}</span> to fetch a model. Nothing is required if you pick a hosted option instead.
              </div>
            )}
            <div className="set-row">
              <button className="btn btn-primary" disabled={busy || keyNeeded} onClick={() => void save()}>
                {busy ? "Testing…" : "Save & test"}
              </button>
              {ok === true ? <span className="pill ok">reachable</span> : null}
              {ok === false ? <span className="pill err">no response</span> : null}
            </div>
            {note ? <div className="set-note">{note}</div> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
