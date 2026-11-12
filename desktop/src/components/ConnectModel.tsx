import { useEffect, useMemo, useState } from "react";
import {
  ChatGptIcon,
  ClaudeIcon,
  CloudIcon,
  DeepseekIcon,
  GoogleGeminiIcon,
  MetaIcon,
  MistralIcon,
  QwenIcon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import { api } from "../lib/api";
import Icon from "./Icon";
import type { Config, ModelsResp } from "../lib/types";

type Kind = "ollama" | "openai" | "anthropic";
type Mode = "local" | "cloud";

interface Brand {
  id: string;
  name: string;
  kind: Kind;
  url: string;
}
interface Model {
  id: string;
  name: string;
  brand: string;
  mode: Mode;
  tier: "fast" | "balanced" | "deep";
  sizeGb?: number;
  note: string;
}

const TIERS: Array<{ id: Model["tier"]; label: string }> = [
  { id: "fast", label: "Fast" },
  { id: "balanced", label: "Balanced" },
  { id: "deep", label: "Deep" },
];

/** Brand marks. The four with a real glyph get it; the rest carry initials,
 *  which reads more honestly than reusing someone else's logo. */
const BRAND_MARKS: Record<string, { icon?: Parameters<typeof Icon>[0]["icon"]; text?: string }> = {
  openai: { icon: ChatGptIcon },
  anthropic: { icon: ClaudeIcon },
  deepseek: { icon: DeepseekIcon },
  "deepseek-cloud": { icon: DeepseekIcon },
  google: { icon: GoogleGeminiIcon },
  "google-cloud": { icon: GoogleGeminiIcon },
  mistral: { icon: MistralIcon },
  "mistral-cloud": { icon: MistralIcon },
  meta: { icon: MetaIcon },
  qwen: { icon: QwenIcon },
  microsoft: { text: "φ" },
  openrouter: { text: "OR" },
};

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
  const catalog = models?.catalog;
  const brands: Brand[] = catalog?.brands ?? [];
  const allModels: Model[] = catalog?.models ?? [];
  const ramGb = catalog?.ramGb ?? 0;
  const currentKind = (models?.provider.kind ?? config?.kind ?? "ollama") as Kind;
  const currentModel = models?.provider.model || config?.model || "";

  const [mode, setMode] = useState<Mode>(currentKind === "ollama" ? "local" : "cloud");
  const [brand, setBrand] = useState<string>("");
  const [modelId, setModelId] = useState<string>(currentModel);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const brandsInMode = useMemo(() => brands.filter((b) => b.kind === "ollama" === (mode === "local")), [brands, mode]);
  const modelsInBrand = useMemo(
    () => allModels.filter((m) => m.brand === brand && m.mode === mode),
    [allModels, brand, mode],
  );
  const selected = allModels.find((m) => m.id === modelId && m.mode === mode) ?? modelsInBrand[0];
  const selectedBrand = brands.find((b) => b.id === brand);

  // Land on the brand that owns the current model, or the first one.
  useEffect(() => {
    if (!brands.length) return;
    const owner = allModels.find((m) => m.id === currentModel && m.mode === mode)?.brand;
    setBrand((prev) => (prev && brands.some((b) => b.id === prev && b.kind === "ollama" === (mode === "local")) ? prev : owner ?? brandsInMode[0]?.id ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brands.length, mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fits = (m: Model) => m.mode !== "local" || !m.sizeGb || !ramGb || m.sizeGb <= ramGb * 0.7;

  async function save() {
    if (!selected || !selectedBrand) return;
    setBusy(true);
    setNote(null);
    setFailed(false);
    try {
      await api.setProvider({
        kind: selectedBrand.kind,
        url: selectedBrand.kind === "ollama" ? "http://localhost:11434" : selectedBrand.url,
        model: selected.id,
        apiKey: apiKey || undefined,
      });
      const t = await api.testModel();
      setApiKey("");
      setNote(`Connected — ${t.model} replied in ${t.ms} ms`);
    } catch (e) {
      setFailed(true);
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      onSaved();
    }
  }

  const keyNeeded = !!selectedBrand && selectedBrand.kind !== "ollama" && !apiKey && !models?.provider.apiKey;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal panel mm-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mm-head">
          <h2>Choose a model</h2>
          <span className="spacer" style={{ flex: 1 }} />
          <button className="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="mm-body">
          <nav className="mm-rail" aria-label="Model families">
            {brandsInMode.map((b) => {
              const mark = BRAND_MARKS[b.id];
              return (
                <button
                  key={b.id}
                  className={`mm-brand${b.id === brand ? " on" : ""}`}
                  onClick={() => setBrand(b.id)}
                  title={b.name}
                  aria-label={b.name}
                >
                  {mark?.icon ? <Icon icon={mark.icon} size={17} /> : <span className="mm-brand-text">{mark?.text ?? b.name.slice(0, 2)}</span>}
                </button>
              );
            })}
          </nav>

          <div className="mm-main">
            <div className="mm-switch" role="group" aria-label="Run locally or in the cloud">
              <button className={mode === "local" ? "on" : ""} onClick={() => setMode("local")}>
                <Icon icon={UserIcon} size={14} />
                This machine
              </button>
              <button className={mode === "cloud" ? "on" : ""} onClick={() => setMode("cloud")}>
                <Icon icon={CloudIcon} size={14} />
                Cloud
              </button>
            </div>

            <div className="mm-list">
              {TIERS.map((tier) => {
                const rows = modelsInBrand.filter((m) => m.tier === tier.id);
                if (!rows.length) return null;
                return (
                  <section className="mm-tier" key={tier.id}>
                    <h4>{tier.label}</h4>
                    {rows.map((m) => {
                      const usable = fits(m);
                      const on = selected?.id === m.id;
                      return (
                        <button
                          key={m.id}
                          className={`mm-row${on ? " on" : ""}${usable ? "" : " unusable"}`}
                          onClick={() => usable && setModelId(m.id)}
                          disabled={!usable}
                        >
                          <span className="mm-row-main">
                            <span className="mm-row-name">{m.name}</span>
                            <span className="mm-row-note">
                              {usable ? m.note : `Needs about ${m.sizeGb} GB of memory — this machine has ${ramGb} GB.`}
                            </span>
                          </span>
                          <span className="mm-row-meta">
                            {m.mode === "local" ? `${m.sizeGb ?? "?"} GB` : selectedBrand?.kind === "anthropic" ? "Anthropic" : "Hosted"}
                          </span>
                          {on ? <span className="mm-check" aria-hidden="true">✓</span> : null}
                        </button>
                      );
                    })}
                  </section>
                );
              })}
              {!modelsInBrand.length ? <p className="mm-empty">No models listed for this family.</p> : null}
            </div>

            <div className="mm-foot">
              {selectedBrand && selectedBrand.kind !== "ollama" ? (
                <input
                  className="input"
                  type="password"
                  placeholder={models?.provider.apiKey ? "A key is already stored — leave blank to keep it" : "API key"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  aria-label="API key"
                />
              ) : selected ? (
                <span className="mm-hint">
                  Fetch it once with <code>ollama pull {selected.id}</code>.
                </span>
              ) : null}
              <button className="btn btn-primary" disabled={busy || !selected || keyNeeded} onClick={() => void save()}>
                {busy ? "Testing…" : "Use this model"}
              </button>
              {note ? <span className={`mm-note${failed ? " bad" : ""}`}>{note}</span> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
