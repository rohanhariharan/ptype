import { useEffect, useRef, useState, type RefObject } from "react";
import { MagicWand01Icon } from "@hugeicons/core-free-icons";
import { api } from "../lib/api";
import Icon from "./Icon";
import "./surface-refine.css";

/** A text selection (or a caret) the wand can replace. The closure captures the
 *  exact range so the prompt's input focus cannot lose it. */
export interface SelectionTarget {
  text: string;
  apply: (next: string) => void;
}

type Mode = "tip" | "prompt";

function WandIcon() {
  return <Icon icon={MagicWand01Icon} size={15} />;
}

export default function SurfaceRefine({
  kind,
  rootRef,
  getSelection,
  getCaret,
}: {
  kind: "markdown" | "code";
  rootRef: RefObject<HTMLDivElement | null>;
  getSelection: () => SelectionTarget | null;
  getCaret: () => SelectionTarget;
}) {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [target, setTarget] = useState<SelectionTarget | null>(null);
  const [mode, setMode] = useState<Mode>("tip");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const selection = useRef(getSelection);
  selection.current = getSelection;
  const caret = useRef(getCaret);
  caret.current = getCaret;
  const saved = useRef<{ target: SelectionTarget; at: number } | null>(null);

  function close() {
    if (closeTimer.current != null) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setAnchor(null);
      setTarget(null);
      setMode("tip");
      setInstruction("");
      setError(null);
      setBusy(false);
      setClosing(false);
      closeTimer.current = null;
    }, 170);
  }

  useEffect(() => {
    return () => {
      if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    };
  }, []);

  async function run(chosen: SelectionTarget, prompt: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await api.refine(chosen.text, prompt, kind);
      if (!result.text.trim()) throw new Error("The model returned nothing.");
      chosen.apply(result.text);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const onDown = (event: MouseEvent) => {
      if (event.detail !== 1) return;
      const current = selection.current();
      saved.current = current ? { target: current, at: Date.now() } : null;
    };

    const onDouble = (event: MouseEvent) => {
      const el = event.target as Element | null;
      if (el?.closest("button, a, .code-float, .md-float, .refine-tip, .refine-prompt")) return;
      if (closeTimer.current != null) {
        window.clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
      setClosing(false);

      const current = selection.current();
      const previous = saved.current;
      const chosen =
        previous &&
        Date.now() - previous.at < 900 &&
        previous.target.text.length > (current?.text.length ?? 0)
          ? previous.target
          : current;

      setTarget(chosen ?? caret.current());
      setAnchor({ x: event.clientX, y: event.clientY });
      setMode("tip");
      setInstruction("");
      setError(null);
    };

    root.addEventListener("mousedown", onDown, true);
    root.addEventListener("dblclick", onDouble);
    return () => {
      root.removeEventListener("mousedown", onDown, true);
      root.removeEventListener("dblclick", onDouble);
    };
  }, [rootRef]);

  useEffect(() => {
    if (!anchor) return;

    const onDocDown = (event: MouseEvent) => {
      const el = event.target as Element | null;
      if (el?.closest(".refine-tip, .refine-prompt")) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onScroll = () => close();

    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("keydown", onKey);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [anchor]);

  if (!anchor) return null;

  const above = anchor.y > 96;
  const style = {
    left: Math.max(90, Math.min(window.innerWidth - 90, anchor.x)),
    top: above ? anchor.y - 12 : anchor.y + 16,
    transform: above ? "translate(-50%, -100%)" : "translate(-50%, 0)",
  };

  return mode === "tip" ? (
    <div
      className={`refine-tip${closing ? " closing" : ""}`}
      style={style}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {busy ? (
        <span className="refine-wand">
          <span className="refine-spinner" />
        </span>
      ) : (
        <button
          className="refine-wand"
          type="button"
          aria-label="Refine with Typecode"
          onClick={() => {
            if (!target) return;
            if (target.text.trim()) void run(target, "");
            else setMode("prompt");
          }}
        >
          <WandIcon />
        </button>
      )}
      {error ? <span className="refine-err">{error}</span> : null}
    </div>
  ) : (
    <form
      className={`refine-prompt${closing ? " closing" : ""}`}
      style={style}
      onMouseDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        if (!target || !instruction.trim() || busy) return;
        void run(target, instruction.trim());
      }}
    >
      <input
        autoFocus
        value={instruction}
        disabled={busy}
        placeholder="Ask Typecode to write or refine here…"
        onChange={(event) => setInstruction(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") close();
        }}
      />
      <button
        className="refine-send"
        type="submit"
        disabled={!instruction.trim() || busy}
        aria-label="Send"
      >
        ↵
      </button>
      {busy ? <span className="refine-label">Typecode is working…</span> : null}
      {error ? <span className="refine-err">{error}</span> : null}
    </form>
  );
}
