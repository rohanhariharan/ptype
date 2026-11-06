"use client";

import { useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { visit } from "unist-util-visit";
import "katex/dist/katex.min.css";

/** A fenced block with a copy affordance. React Markdown gives us the <pre>;
 *  the button sits outside it so selecting the code never picks up the label. */
function CodeBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  function copy() {
    const text = ref.current?.textContent ?? "";
    void copyText(text).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  }

  return (
    <div className="md-code">
      <button className="md-copy" type="button" onClick={copy} aria-label="Copy code" contentEditable={false}>
        {copied ? "copied" : "copy code"}
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}

/** Obsidian's small markdown dialect: [[wikilinks]], ![[embeds]], #tags,
 *  ==highlights== and > [!note] callouts. The output keeps the original text
 *  in data attributes so the editable surface can serialize it back exactly. */
function remarkObsidian() {
  return (tree: any) => {
    // [[Page]], ![[file.png]], #tag, ==highlight==
    visit(tree, "text", (node: any, index: number | undefined, parent: any) => {
      if (!parent || typeof index !== "number") return;
      if (
        parent.type === "link" ||
        parent.type === "linkReference" ||
        parent.type === "image" ||
        parent.type === "imageReference" ||
        parent.type === "inlineCode" ||
        parent.type === "code" ||
        parent.type === "html"
      ) {
        return;
      }
      const value = String(node.value ?? "");
      if (!/!?\[\[|==|(?<=^|[\s(])#[\w/-]/.test(value)) return;

      const pattern =
        /!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[\[([^\]|#]+)(#[^\]|]+)?(?:\|([^\]]+))?\]\]|==([^=]+)==|(?<=^|[\s(])#([\w/-]+)/g;
      const out: any[] = [];
      let last = 0;
      let match: RegExpExecArray | null;

      while ((match = pattern.exec(value))) {
        if (match.index > last) out.push({ type: "text", value: value.slice(last, match.index) });
        const whole = match[0];
        last = match.index + whole.length;

        if (whole.startsWith("![[")) {
          const inner = whole.slice(3, -2);
          const target = inner.split("|")[0].trim();
          if (/^https?:\/\//i.test(target)) {
            out.push({
              type: "image",
              url: target,
              alt: target,
              data: { hProperties: { className: "md-embed-image", "data-embed": inner } },
            });
          } else {
            out.push({
              type: "link",
              url: "#",
              data: { hProperties: { className: "md-embed", "data-embed": inner } },
              children: [{ type: "text", value: target || inner }],
            });
          }
          continue;
        }

        if (whole.startsWith("[[")) {
          const inner = whole.slice(2, -2);
          const [left, alias] = inner.split("|");
          out.push({
            type: "link",
            url: "#",
            data: { hProperties: { className: "md-wikilink", "data-wikilink": inner } },
            children: [{ type: "text", value: alias ?? left }],
          });
          continue;
        }

        if (whole.startsWith("==")) {
          out.push({
            type: "strong",
            data: { hName: "mark", hProperties: { className: "md-highlight" } },
            children: [{ type: "text", value: whole.slice(2, -2) }],
          });
          continue;
        }

        const tag = whole.slice(1);
        out.push({
          type: "link",
          url: "#",
          data: { hProperties: { className: "md-tag", "data-tag": tag } },
          children: [{ type: "text", value: `#${tag}` }],
        });
      }

      if (!out.length) return;
      if (last < value.length) out.push({ type: "text", value: value.slice(last) });
      parent.children.splice(index, 1, ...out);
      return index + out.length;
    });

    // > [!note] Optional title
    visit(tree, "blockquote", (node: any) => {
      const first = node.children?.[0];
      if (!first || first.type !== "paragraph") return;
      const textNode = first.children?.find((child: any) => child.type === "text");
      if (!textNode) return;
      const marker = /^\[!([\w-]+)\]([+-])?\s*([^\n]*)(\n?)/.exec(String(textNode.value ?? ""));
      if (!marker) return;

      const type = marker[1].toLowerCase();
      const title = marker[3].trim();
      textNode.value = String(textNode.value ?? "").slice(marker[0].length);

      const firstIsEmpty = first.children.every((child: any) =>
        child.type === "text" ? !String(child.value ?? "").trim() : false,
      );
      if (firstIsEmpty) node.children.shift();

      node.data = {
        hName: "div",
        hProperties: {
          className: `callout callout-${type}${title ? " has-title" : ""}`,
          "data-callout": type,
        },
      };

      if (title) {
        node.children.unshift({
          type: "paragraph",
          data: { hName: "div", hProperties: { className: "callout-title" } },
          children: [{ type: "text", value: title }],
        });
      }
    });
  };
}

const components: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  a: ({ node: _node, className, ...props }) => {
    const internal =
      typeof className === "string" && /md-(wikilink|tag|embed)/.test(className);
    return (
      <a
        {...props}
        className={className}
        {...(internal ? {} : { target: "_blank", rel: "noreferrer" })}
        onClick={internal ? (event) => event.preventDefault() : undefined}
      />
    );
  },
};

export default function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkObsidian]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
