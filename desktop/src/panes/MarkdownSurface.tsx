import { memo, useEffect, useRef, useState } from "react";
import Markdown from "../components/Markdown";
import SurfaceRefine, { type SelectionTarget } from "../components/SurfaceRefine";
import { api } from "../lib/api";
import type { SurfaceRequest } from "../lib/types";
import "./markdown-surface.css";

/** A markdown document the agent and the person edit together. The rendered
 *  page is the editor: click into it and type. The agent's file writes land
 *  live, with a virtual caret at the changed words. */

type Flash = { id: number; snippet: string } | null;

const Rendered = memo(function Rendered({ text }: { text: string }) {
  return <Markdown text={text} />;
});

function snippetOf(markdownText: string): string {
  const line =
    markdownText
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) ?? markdownText;
  return line
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[[ xX]\]/g, " ")
    .replace(/^[#>\-*\d.\s]+/, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 36);
}

function diffRange(before: string, after: string): { from: number; to: number } {
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let back = 0;
  while (
    back < before.length - from &&
    back < after.length - from &&
    before[before.length - 1 - back] === after[after.length - 1 - back]
  ) {
    back++;
  }
  return { from, to: Math.max(from, after.length - back) };
}

function findText(root: HTMLElement, needle: string): { node: Text; index: number } | null {
  if (!needle) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent ?? "";
    const index = text.indexOf(needle);
    if (index >= 0) return { node: node as Text, index };
    node = walker.nextNode();
  }
  return null;
}

/** One rendered block, back to markdown. */
function nodeToMd(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "button" || tag === "script" || tag === "style") return "";
  if (el.classList.contains("md-copy") || el.classList.contains("md-live-caret")) return "";

  const children = () => Array.from(el.childNodes).map(nodeToMd).join("");

  // Obsidian callout: > [!note] Title
  if (tag === "div" && el.classList.contains("callout")) {
    const type = el.getAttribute("data-callout") || "note";
    const titleEl = Array.from(el.children).find((child) =>
      child.classList.contains("callout-title"),
    );
    const title = titleEl?.textContent?.trim() ?? "";
    const body = Array.from(el.childNodes)
      .filter((child) => child !== titleEl)
      .map(nodeToMd)
      .join("")
      .trim();
    const head = `> [!${type}]${title ? ` ${title}` : ""}`;
    const lines = body ? body.split("\n").map((line) => `> ${line}`).join("\n") : "";
    return `${head}\n${lines}\n\n`;
  }

  if (tag === "mark") return `==${children()}==`;

  // KaTeX keeps the original TeX in an annotation; use that, not the glyphs.
  if (tag === "span" && el.classList.contains("katex-display")) {
    const tex = el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? "";
    return tex ? `\n\n$$\n${tex}\n$$\n\n` : children();
  }
  if (tag === "span" && el.classList.contains("katex")) {
    const tex = el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? "";
    return tex ? `$${tex}$` : children();
  }

  switch (tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
      return `${"#".repeat(Number(tag[1]))} ${children().trim()}\n\n`;
    case "p":
    case "div":
      return `${children().trim()}\n\n`;
    case "br":
      return "\n";
    case "strong":
    case "b":
      return `**${children()}**`;
    case "em":
    case "i":
      return `*${children()}*`;
    case "del":
    case "s":
      return `~~${children()}~~`;
    case "a": {
      if (el.classList.contains("md-wikilink")) {
        return `[[${el.getAttribute("data-wikilink") ?? el.textContent ?? ""}]]`;
      }
      if (el.classList.contains("md-tag")) {
        const tag = el.getAttribute("data-tag") ?? (el.textContent ?? "").replace(/^#/, "");
        return `#${tag}`;
      }
      if (el.classList.contains("md-embed")) {
        return `![[${el.getAttribute("data-embed") ?? el.textContent ?? ""}]]`;
      }
      return `[${children()}](${el.getAttribute("href") ?? ""})`;
    }
    case "img": {
      const embed = el.getAttribute("data-embed");
      if (embed) return `![[${embed}]]`;
      return `![${el.getAttribute("alt") ?? ""}](${el.getAttribute("src") ?? ""})`;
    }
    case "code": {
      const parent = el.parentElement;
      if (parent && parent.tagName.toLowerCase() === "pre") return "";
      return `\`${el.textContent ?? ""}\``;
    }
    case "pre": {
      const code = el.querySelector("code");
      const lang = code?.className.match(/language-([\w-]+)/)?.[1] ?? "";
      const body = (code?.textContent ?? el.textContent ?? "").replace(/\n$/, "");
      return `\n\n\`\`\`${lang}\n${body}\n\`\`\`\n\n`;
    }
    case "blockquote":
      return `> ${children().trim().replace(/\n/g, "\n> ")}\n\n`;
    case "ul":
    case "ol": {
      const ordered = tag === "ol";
      const items = Array.from(el.children).filter((child) => child.tagName.toLowerCase() === "li");
      const lines = items.map((li, index) => {
        const box = li.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
        const rest = Array.from(li.childNodes)
          .filter((child) => child !== box)
          .map(nodeToMd)
          .join("")
          .trim()
          .replace(/\n/g, "\n  ");
        const marker = ordered ? `${index + 1}. ` : "- ";
        if (box) return `${marker}${box.checked ? "[x]" : "[ ]"} ${rest}`;
        return `${marker}${rest}`;
      });
      return `${lines.join("\n")}\n\n`;
    }
    case "li":
      return children();
    case "hr":
      return "---\n\n";
    case "input": {
      const box = el as HTMLInputElement;
      if (box.type === "checkbox") return box.checked ? "[x] " : "[ ] ";
      return "";
    }
    case "table": {
      const rows = Array.from(el.querySelectorAll("tr"));
      const lines = rows.map((tr, row) => {
        const cells = Array.from(tr.children).map((cell) => (cell.textContent ?? "").trim());
        const line = `| ${cells.join(" | ")} |`;
        if (row === 0) return `${line}\n| ${cells.map(() => "---").join(" | ")} |`;
        return line;
      });
      return `${lines.join("\n")}\n\n`;
    }
    default:
      return children();
  }
}

function htmlToMd(root: Element): string {
  const out = Array.from(root.children).map(nodeToMd).join("");
  return out.replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function placeCaret(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function replaceBlock(old: HTMLElement, tag: string, text: string): void {
  const next = document.createElement(tag);
  next.textContent = text;
  old.replaceWith(next);
  placeCaret(next);
}

function replaceWithList(old: HTMLElement, ordered: boolean, text: string): void {
  const list = document.createElement(ordered ? "ol" : "ul");
  const item = document.createElement("li");
  item.textContent = text;
  list.append(item);
  old.replaceWith(list);
  placeCaret(item);
}

/** Turn the markdown prefixes into real blocks as the person types them. */
function applyInputRules(root: HTMLElement): void {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const anchor = selection.anchorNode;
  const el =
    anchor?.nodeType === Node.TEXT_NODE
      ? anchor.parentElement
      : anchor instanceof Element
        ? anchor
        : null;
  const block = el?.closest("p,div") as HTMLElement | null;
  if (
    !block ||
    !root.contains(block) ||
    block === root ||
    block.closest("li,blockquote,pre,table")
  ) {
    return;
  }

  const text = block.textContent ?? "";
  const heading = /^(#{1,6})\s/.exec(text);
  if (heading) {
    replaceBlock(block, `h${heading[1].length}`, text.slice(heading[0].length));
    return;
  }
  const quote = /^>\s/.exec(text);
  if (quote) {
    replaceBlock(block, "blockquote", text.slice(quote[0].length));
    return;
  }
  const bullet = /^[-*]\s/.exec(text);
  if (bullet) {
    replaceWithList(block, false, text.slice(bullet[0].length));
    return;
  }
  const ordered = /^\d+\.\s/.exec(text);
  if (ordered) {
    replaceWithList(block, true, text.slice(ordered[0].length));
  }
}

export default function MarkdownSurface({ surface }: { surface: SurfaceRequest }) {
  const path = surface.path ?? "";
  const [text, setText] = useState("");
  const [status, setStatus] = useState<"loading" | "saved" | "saving" | "typing" | "new" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);

  const reader = useRef<HTMLDivElement | null>(null);
  const page = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dirty = useRef(false);
  const lastDisk = useRef("");
  const textRef = useRef("");
  const saveTimer = useRef<number | null>(null);
  const firstLoad = useRef(true);

  async function persist(next: string) {
    if (!path) return;
    try {
      const result = await api.writeText(path, next);
      if (!result.ok) {
        setError(result.output ?? "could not save this file");
        setStatus("error");
        return;
      }
      lastDisk.current = next;
      dirty.current = false;
      setError(null);
      setStatus("saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }

  function scheduleSave(next: string) {
    dirty.current = true;
    if (saveTimer.current != null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void persist(next), 650);
  }

  function sync() {
    const root = page.current;
    if (!root) return;
    const md = root.querySelector(".md");
    if (!md) return;
    md.querySelectorAll(".md-live-caret").forEach((node) => node.remove());
    md.querySelectorAll(".md-live-hit").forEach((node) => node.classList.remove("md-live-hit"));
    applyInputRules(md as HTMLElement);
    const next = htmlToMd(md);
    textRef.current = next;
    setStatus("saving");
    scheduleSave(next);
  }

  function insertRefined(next: string, range: Range | null) {
    const md = page.current?.querySelector(".md");
    if (!md) return;
    try {
      if (range) {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    } catch {
      /* the saved range can go stale after an agent write */
    }
    const html = `<span class="pip-refined" style="white-space:pre-wrap">${escapeHtml(next)}</span>`;
    const ok = document.execCommand("insertHTML", false, html);
    if (!ok) document.execCommand("insertText", false, next);
    sync();
    window.setTimeout(() => {
      page.current?.querySelectorAll(".pip-refined").forEach((node) => {
        node.classList.add("pip-refined-out");
        window.setTimeout(() => {
          node.classList.remove("pip-refined");
          node.classList.remove("pip-refined-out");
        }, 280);
      });
    }, 900);
  }

  function getSelectionTarget(): SelectionTarget | null {
    const md = page.current?.querySelector(".md");
    const selection = window.getSelection();
    if (!md || !selection || !selection.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!md.contains(range.commonAncestorContainer)) return null;
    const text = selection.toString();
    if (!text.trim()) return null;
    const saved = range.cloneRange();
    return { text, apply: (next) => insertRefined(next, saved) };
  }

  function getCaretTarget(): SelectionTarget {
    const md = page.current?.querySelector(".md");
    const selection = window.getSelection();
    let saved: Range | null = null;
    if (md && selection && selection.rangeCount) {
      const range = selection.getRangeAt(0);
      if (md.contains(range.commonAncestorContainer)) saved = range.cloneRange();
    }
    return { text: "", apply: (next) => insertRefined(next, saved) };
  }

  function applyRemote(next: string, live: boolean) {
    const before = textRef.current;
    lastDisk.current = next;
    textRef.current = next;
    dirty.current = false;
    setText(next);
    setPending(null);

    if (!live) {
      setStatus("saved");
      return;
    }

    setStatus("typing");
    const range = diffRange(before, next);
    const snippet = snippetOf(next.slice(range.from, range.to));
    setFlash({ id: Date.now(), snippet });

    window.setTimeout(() => {
      setStatus((current) => (current === "typing" ? "saved" : current));
      setFlash(null);
    }, 1800);
  }

  // Follow the file while the agent works on it.
  useEffect(() => {
    if (!path) return;
    let alive = true;

    const load = async () => {
      try {
        const result = await api.readText(path);
        if (!alive) return;

        if (!result.ok) {
          const missing = /ENOENT|no such file|not found/i.test(result.output ?? "");
          if (missing) {
            setError(null);
            setStatus((current) => (current === "saved" || current === "saving" ? current : "new"));
            return;
          }
          setError(result.output ?? "could not read this file");
          setStatus("error");
          return;
        }

        if (result.text === lastDisk.current) {
          if (firstLoad.current) {
            firstLoad.current = false;
            setStatus((current) => (current === "loading" ? "saved" : current));
          }
          return;
        }

        if (dirty.current) {
          setPending(result.text);
          return;
        }
        applyRemote(result.text, !firstLoad.current);
        firstLoad.current = false;
        setError(null);
      } catch (e) {
        if (alive) {
          setError(e instanceof Error ? e.message : String(e));
          setStatus("error");
        }
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 700);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  // Drop a virtual caret into the rendered page at the agent's change.
  useEffect(() => {
    if (!flash) return;
    const root = page.current?.querySelector(".md") as HTMLElement | null;
    if (!root) return;

    root.querySelectorAll(".md-live-caret").forEach((node) => node.remove());
    root.querySelectorAll(".md-live-hit").forEach((node) => node.classList.remove("md-live-hit"));

    let hit = findText(root, flash.snippet);
    if (!hit && flash.snippet.length > 14) {
      hit = findText(root, flash.snippet.slice(0, 14));
    }
    if (!hit) return;

    const range = document.createRange();
    range.setStart(hit.node, hit.index);
    range.collapse(true);
    const caret = document.createElement("span");
    caret.className = "md-live-caret";
    range.insertNode(caret);

    const block = hit.node.parentElement?.closest("p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,.callout");
    if (block) {
      block.classList.add("md-live-hit");
      block.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [flash]);

  // Make the rendered markdown itself the editable surface.
  useEffect(() => {
    const md = page.current?.querySelector(".md");
    if (!md) return;
    md.setAttribute("contenteditable", "true");
    md.setAttribute("spellcheck", "true");
    md.setAttribute("role", "textbox");
    md.setAttribute("aria-multiline", "true");
    md.setAttribute("aria-label", "Markdown document");
  }, [text]);

  if (!path) {
    return (
      <div className="surface">
        <div className="surface-empty">
          This markdown surface has no file. The agent can pass a workspace path when it opens it.
        </div>
      </div>
    );
  }

  return (
    <div className="surface md-surface" ref={surfaceRef}>
      {pending ? (
        <div className="md-banner">
          <span>Pip changed this file while you were typing.</span>
          <button
            className="btn btn-sm"
            onClick={() => {
              dirty.current = false;
              applyRemote(pending!, true);
            }}
          >
            Load Pip's version
          </button>
          <button className="btn btn-sm" onClick={() => setPending(null)}>
            Keep mine
          </button>
        </div>
      ) : null}

      {error ? <div className="md-banner error">{error}</div> : null}

      <div className="md-reader" ref={reader}>
        <div
          className="md-page"
          ref={page}
          data-status={status}
          aria-busy={status === "saving" || status === "typing"}
          onInput={sync}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && !event.altKey) {
              const key = event.key.toLowerCase();
              if (key === "b" || key === "i") {
                event.preventDefault();
                document.execCommand(key === "b" ? "bold" : "italic");
                sync();
              }
            }
          }}
          onPaste={(event) => {
            event.preventDefault();
            const plain = event.clipboardData.getData("text/plain");
            document.execCommand("insertText", false, plain);
          }}
        >
          <Rendered text={text} />
        </div>
      </div>

      <SurfaceRefine
        kind="markdown"
        rootRef={surfaceRef}
        getSelection={getSelectionTarget}
        getCaret={getCaretTarget}
      />
    </div>
  );
}
