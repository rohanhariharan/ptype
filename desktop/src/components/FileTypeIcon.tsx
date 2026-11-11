import type { IconType } from "@icons-pack/react-simple-icons";
import {
  SiC,
  SiCplusplus,
  SiCss,
  SiGnubash,
  SiGo,
  SiHtml5,
  SiJavascript,
  SiJson,
  SiMarkdown,
  SiOpenjdk,
  SiPython,
  SiRust,
  SiSvg,
  SiToml,
  SiTypescript,
  SiXml,
  SiYaml,
} from "@icons-pack/react-simple-icons";

/** A tiny paper tile with the language's real brand mark, so dark logos stay
 *  readable on the app's dark tab bar. */

const ICONS: Record<string, { Icon: IconType; name: string }> = {
  ts: { Icon: SiTypescript, name: "TypeScript" },
  tsx: { Icon: SiTypescript, name: "TypeScript" },
  js: { Icon: SiJavascript, name: "JavaScript" },
  jsx: { Icon: SiJavascript, name: "JavaScript" },
  mjs: { Icon: SiJavascript, name: "JavaScript" },
  cjs: { Icon: SiJavascript, name: "JavaScript" },
  py: { Icon: SiPython, name: "Python" },
  md: { Icon: SiMarkdown, name: "Markdown" },
  mdx: { Icon: SiMarkdown, name: "Markdown" },
  rs: { Icon: SiRust, name: "Rust" },
  go: { Icon: SiGo, name: "Go" },
  json: { Icon: SiJson, name: "JSON" },
  css: { Icon: SiCss, name: "CSS" },
  scss: { Icon: SiCss, name: "SCSS" },
  less: { Icon: SiCss, name: "Less" },
  html: { Icon: SiHtml5, name: "HTML" },
  htm: { Icon: SiHtml5, name: "HTML" },
  c: { Icon: SiC, name: "C" },
  h: { Icon: SiC, name: "C header" },
  cc: { Icon: SiCplusplus, name: "C++" },
  cpp: { Icon: SiCplusplus, name: "C++" },
  cxx: { Icon: SiCplusplus, name: "C++" },
  hpp: { Icon: SiCplusplus, name: "C++ header" },
  sh: { Icon: SiGnubash, name: "Shell" },
  bash: { Icon: SiGnubash, name: "Bash" },
  zsh: { Icon: SiGnubash, name: "Zsh" },
  yml: { Icon: SiYaml, name: "YAML" },
  yaml: { Icon: SiYaml, name: "YAML" },
  java: { Icon: SiOpenjdk, name: "Java" },
  toml: { Icon: SiToml, name: "TOML" },
  xml: { Icon: SiXml, name: "XML" },
  svg: { Icon: SiSvg, name: "SVG" },
};

function Fallback() {
  return (
    <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.3">
      <path d="M4 1.6h5l3 3V14.4H4z" />
      <path d="M9 1.6V5h3" />
    </svg>
  );
}

export default function FileTypeIcon({ path }: { path: string }) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const entry = ICONS[ext];
  const Icon = entry?.Icon;
  return (
    <span className="file-type-icon" title={entry?.name ?? ext.toUpperCase()}>
      {Icon ? <Icon size={14} color="currentColor" /> : <Fallback />}
    </span>
  );
}
