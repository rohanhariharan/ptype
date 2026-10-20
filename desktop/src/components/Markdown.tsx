import type { ReactNode } from "react";

/** A small, safe markdown renderer for memory files (no HTML injection). */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("**")) {
      out.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("*")) {
      out.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("`")) {
      out.push(
        <code
          key={key++}
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.9em",
            padding: "1px 5px",
            borderRadius: 5,
            background: "rgba(255,255,255,0.07)",
            color: "var(--ink)",
          }}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      const link = /\[([^\]]+)\]\(([^)]+)\)/.exec(token);
      if (link) {
        out.push(
          <a key={key++} href={link[2]} target="_blank" rel="noreferrer" style={{ color: "var(--r4)" }}>
            {link[1]}
          </a>,
        );
      } else {
        out.push(token);
      }
    }
    last = m.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trimStart().startsWith("```")) {
      i++;
      const code: string[] = [];
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
        code.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={key++}
          style={{
            margin: "10px 0",
            padding: "12px 14px",
            borderRadius: 10,
            border: "1px solid var(--hair)",
            background: "rgba(0,0,0,0.28)",
            overflowX: "auto",
            fontFamily: "var(--font-mono)",
            fontSize: 12.5,
            lineHeight: 1.55,
            color: "var(--ink)",
          }}
        >
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const size = level === 1 ? 24 : level === 2 ? 19 : level === 3 ? 16 : 14;
      blocks.push(
        <div
          key={key++}
          style={{
            margin: level === 1 ? "4px 0 10px" : "14px 0 6px",
            fontSize: size,
            fontWeight: 600,
            color: "var(--ink)",
            fontFamily: level <= 2 ? "var(--font-accent)" : undefined,
          }}
        >
          {inline(heading[2])}
        </div>,
      );
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={key++} style={{ margin: "8px 0", paddingLeft: 20, color: "var(--muted)" }}>
          {items.map((item, j) => (
            <li key={j} style={{ margin: "3px 0", lineHeight: 1.55 }}>{inline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={key++} style={{ margin: "8px 0", paddingLeft: 20, color: "var(--muted)" }}>
          {items.map((item, j) => (
            <li key={j} style={{ margin: "3px 0", lineHeight: 1.55 }}>{inline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    if (line.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        quote.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          style={{
            margin: "10px 0",
            paddingLeft: 12,
            borderLeft: "2px solid var(--hair-2)",
            color: "var(--faint)",
            fontStyle: "italic",
          }}
        >
          {quote.map((l, j) => (
            <div key={j}>{inline(l)}</div>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (line.trim() === "") {
      i++;
      continue;
    }

    const paragraph: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s|```|>|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])
    ) {
      paragraph.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={key++} style={{ margin: "8px 0", lineHeight: 1.65, color: "var(--muted)" }}>
        {inline(paragraph.join(" "))}
      </p>,
    );
  }

  return <div>{blocks}</div>;
}
