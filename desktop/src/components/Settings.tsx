import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import type { DevServer, ModelProbe } from "../lib/types";
import { BACKDROP_SCENES, type BackdropOptions } from "./MatrixBackdrop";
import { useModels, type EngineState } from "../lib/useEngine";
import { isTauri } from "../lib/workbench";
import { LegalDocument } from "./Legal";
import { BUILTIN_THEMES, loadCustomThemes, saveCustomThemes, slug, themeById, type Theme } from "../lib/themes";
import {
  FAILURE_SOUNDS,
  SUCCESS_SOUNDS,
  chosenFailureSound,
  chosenSuccessSound,
  playSound,
  setFailureSound,
  setSuccessSound,
} from "../lib/sounds";
import { desktopNotificationsOn, setDesktopNotifications } from "../lib/notify";

/**
 * Settings is a tab, not a dialog. A rail of grouped categories, one column of
 * content, and no rules anywhere — groups separate by distance, not hairlines.
 * Updates sits outside the groups at the bottom of the rail because it is not a
 * setting: it is the app reporting on itself.
 */

/** The three endpoints Pip can talk to. The labels say what the choice means;
 *  the address underneath is the detail. */
const KINDS: { id: string; label: string; service: string; url: string }[] = [
  { id: "ollama", label: "This machine", service: "Ollama", url: "http://localhost:11434" },
  { id: "openai", label: "OpenAI", service: "OpenAI", url: "https://api.openai.com" },
  { id: "anthropic", label: "Anthropic", service: "Anthropic", url: "https://api.anthropic.com" },
];

const kindService = (id: string) => KINDS.find((k) => k.id === id)?.service ?? id;

const kindLabel = (id: string) => KINDS.find((k) => k.id === id)?.label ?? id;

/** A failed test arrives as a fetch or HTTP detail. Say what the address did. */
function probeMessage(raw: string, keyed = true): string {
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up|other side closed/i.test(raw))
    return "Nothing answered at that address. Is the server running?";
  if (/\b401\b|unauthoriz|invalid api key|incorrect api key/i.test(raw))
    return keyed ? "That key was rejected." : "This endpoint wants a key. Add it under Address and key.";
  if (/\b404\b/.test(raw)) return "That address has no chat endpoint. Some gateways want /v1 on the end.";
  if (/timed out|timeout|aborted/i.test(raw)) return "It did not answer in 45 seconds.";
  return raw;
}

const SANS_FONTS: { id: string; name: string; stack: string }[] = [
  { id: "inter", name: "Inter", stack: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif' },
  { id: "switzer", name: "Switzer", stack: '"Switzer", "Inter", -apple-system, system-ui, sans-serif' },
  { id: "system", name: "System", stack: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif' },
];

const ACCENT_FONTS: { id: string; name: string; stack: string }[] = [
  { id: "switzer", name: "Switzer", stack: '"Switzer", "Inter", -apple-system, system-ui, sans-serif' },
  { id: "inter", name: "Inter", stack: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif' },
  { id: "system", name: "System", stack: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif' },
];

const LAYOUTS: { id: string; name: string; note: string }[] = [
  { id: "comfortable", name: "Comfortable", note: "cards and soft depth" },
  { id: "ledger", name: "Ledger", note: "rows, hairlines, compact" },
  { id: "broadsheet", name: "Broadsheet", note: "editorial grid and rules" },
];

type Section =
  | "general"
  | "notifications"
  | "type"
  | "art"
  | "start"
  | "theme"
  | "layout"
  | "mascot"
  | "themes"
  | "advanced"
  | "provider"
  | "permissions"
  | "engine"
  | "serve"
  | "porch"
  | "legal"
  | "updates";

const TITLES: Record<Section, string> = {
  general: "General",
  notifications: "Notifications",
  type: "Typeface",
  art: "Art",
  start: "Start screen",
  theme: "Theme",
  layout: "Layout",
  mascot: "Mascot",
  themes: "Custom themes",
  advanced: "Advanced",
  provider: "Provider",
  permissions: "Permissions",
  engine: "Engine",
  serve: "Serve",
  porch: "Porch",
  legal: "Legal",
  updates: "Updates",
};


// ---- icons ---------------------------------------------------------------

type IconName =
  | "app"
  | "type"
  | "image"
  | "star"
  | "palette"
  | "gear"
  | "sliders"
  | "sun"
  | "chip"
  | "plug"
  | "lock"
  | "server"
  | "play"
  | "download"
  | "info"
  | "doc"
  | "search"
  | "bell"
  | "folder"
  | "copy"
  | "external";

const ICONS: Record<IconName, ReactNode> = {
  type: (
    <>
      <path d="M5 19 12 5l7 14" />
      <path d="M8.5 14h7" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4.5 17 4.6-4.4 3.2 3 2.3-2.2 4.9 4.5" />
    </>
  ),
  star: <path d="M12 4.2l2.3 5.2 5.5.6-4.1 3.8 1.1 5.5L12 16.6l-4.8 2.7 1.1-5.5-4.1-3.8 5.5-.6Z" />,
  palette: (
    <>
      <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.2-1.8-1.2-2.8 0-.8.7-1.4 1.6-1.4H16a4.2 4.2 0 0 0 4.2-4.2C20.2 6.6 16.6 3.5 12 3.5Z" />
      <path d="M7.6 9.2h.01M10.4 7h.01M14.4 7.4h.01" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 3.4v2.2M12 18.4v2.2M4.6 12H2.4M21.6 12h-2.2M6.7 6.7 5.1 5.1M18.9 18.9l-1.6-1.6M17.3 6.7l1.6-1.6M5.1 18.9l1.6-1.6" />
    </>
  ),
  app: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M3.5 9h17" />
    </>
  ),
  sliders: (
    <>
      <path d="M5 7h9M18 7h1M5 17h3M12 17h7" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
    </>
  ),
  chip: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />
    </>
  ),
  plug: (
    <>
      <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0Z" />
      <path d="M12 17v4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  server: (
    <>
      <rect x="3.5" y="4" width="17" height="6" rx="1.6" />
      <rect x="3.5" y="14" width="17" height="6" rx="1.6" />
      <path d="M7 7h.01M7 17h.01" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M10.5 9.5 15 12l-4.5 2.5Z" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v10M8 11l4 4 4-4" />
      <path d="M5 19h14" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 11v6M12 8h.01" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.4" />
      <path d="m15.6 15.6 4.4 4.4" />
    </>
  ),
  bell: (
    <>
      <path d="M12 4.4a5.4 5.4 0 0 0-5.4 5.4c0 3.9-1.4 5.3-2 5.9h14.8c-.6-.6-2-2-2-5.9A5.4 5.4 0 0 0 12 4.4Z" />
      <path d="M9.9 19.1a2.3 2.3 0 0 0 4.2 0" />
    </>
  ),
  folder: <path d="M3.6 7.2a2 2 0 0 1 2-2h3.6l2 2.4h5.2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2Z" />,
  copy: (
    <>
      <rect x="8.6" y="8.6" width="10.8" height="10.8" rx="2" />
      <path d="M15.4 5.6a2 2 0 0 0-2-2H5.6a2 2 0 0 0-2 2v7.8a2 2 0 0 0 2 2" />
    </>
  ),
  external: (
    <>
      <path d="M13.6 4.6h5.8v5.8" />
      <path d="M19.4 4.6 11 13" />
      <path d="M17.4 14.2v3.2a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2V7.6a2 2 0 0 1 2-2h3.2" />
    </>
  ),
  doc: (
    <>
      <path d="M7 3h7l4 4v14H7Z" />
      <path d="M14 3v4h4" />
    </>
  ),
};

function Ic({ name }: { name: IconName }) {
  return (
    <svg
      className="sp-ic"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}

/** The rail, grouped the way the app is: appearance, then the machinery. */
const NAV: { id: Section; label: string; icon: IconName; words: string; group: string }[] = [
  { id: "general", label: "General", icon: "sliders", words: "account sign in handle github google", group: "app" },
  { id: "notifications", label: "Notifications", icon: "bell", words: "sound chime alert desktop banner", group: "app" },
  { id: "type", label: "Typeface", icon: "type", words: "font text serif sans", group: "customize" },
  { id: "theme", label: "Theme", icon: "sun", words: "dark light palette colour color", group: "customize" },
  { id: "art", label: "Art", icon: "image", words: "backdrop matrix scenes still", group: "customize" },
  { id: "start", label: "Start screen", icon: "play", words: "hints placeholder greeting", group: "customize" },
  { id: "layout", label: "Layout", icon: "sliders", words: "tab bar position bottom", group: "customize" },
  { id: "mascot", label: "Mascot", icon: "star", words: "pip flame", group: "customize" },
  { id: "themes", label: "Custom themes", icon: "palette", words: "palette create colours", group: "customize" },
  { id: "advanced", label: "Advanced", icon: "gear", words: "json config import export", group: "customize" },
  { id: "provider", label: "Provider", icon: "plug", words: "model endpoint api key ollama openai anthropic", group: "model" },
  { id: "permissions", label: "Permissions", icon: "lock", words: "allow tools always", group: "work" },
  { id: "engine", label: "Engine", icon: "chip", words: "server address loopback", group: "server" },
  { id: "serve", label: "Serve", icon: "play", words: "dev servers ports", group: "server" },
  { id: "porch", label: "Porch", icon: "plug", words: "lan rooms nearby hosts", group: "server" },
  { id: "legal", label: "Legal", icon: "doc", words: "licences terms privacy", group: "about" },
];

function RailItem({
  item,
  active,
  onSelect,
}: {
  item: (typeof NAV)[number];
  active: boolean;
  onSelect: (id: Section) => void;
}) {
  return (
    <button
      className={`sp-item${active ? " on" : ""}`}
      aria-current={active ? "page" : undefined}
      onClick={() => onSelect(item.id)}
    >
      <Ic name={item.icon} />
      <span>{item.label}</span>
    </button>
  );
}

/** Where the tabs sit, drawn small — the same window three ways. */
function TabbarPreview({ where }: { where: "top" | "bottom" | "left" | "right" }) {
  const side = where === "left" || where === "right";
  const strip = side
    ? { x: where === "left" ? 4 : 66, y: 4, w: 26, h: 54, r: 5 }
    : { x: 4, y: where === "bottom" ? 49 : 4, w: 88, h: 9, r: 4 };
  const lines = where === "bottom"
    ? { x: 10, rows: [{ y: 15, w: 50 }, { y: 22, w: 42 }, { y: 29, w: 46 }, { y: 36, w: 30 }] }
    : where === "top"
      ? { x: 10, rows: [{ y: 21, w: 50 }, { y: 28, w: 42 }, { y: 35, w: 46 }, { y: 42, w: 30 }] }
      : where === "left"
        ? { x: 38, rows: [{ y: 15, w: 44 }, { y: 22, w: 34 }, { y: 29, w: 40 }, { y: 36, w: 28 }] }
        : { x: 10, rows: [{ y: 15, w: 42 }, { y: 22, w: 50 }, { y: 29, w: 36 }, { y: 36, w: 44 }] };
  return (
    <svg className="tabbar-preview" viewBox="0 0 96 62" aria-hidden="true">
      <rect x=".5" y=".5" width="95" height="61" rx="8" fill="var(--glass)" stroke="var(--hair-2)" />
      {lines.rows.map((row, i) => (
        <rect
          key={i}
          x={lines.x}
          y={row.y}
          width={row.w}
          height="2.6"
          rx="1.3"
          fill="var(--faint)"
          opacity=".4"
        />
      ))}
      <rect
        x={strip.x}
        y={strip.y}
        width={strip.w}
        height={strip.h}
        rx={strip.r}
        fill="var(--glass-2)"
        stroke="var(--hair-2)"
      />
      {side
        ? [0, 1, 2].map((i) => (
            <rect
              key={i}
              x={strip.x + 4}
              y={strip.y + 6 + i * 9}
              width={strip.w - 8}
              height="5"
              rx="2.5"
              fill={i === 0 ? "var(--ink)" : "var(--faint)"}
              opacity={i === 0 ? 0.8 : 0.35}
            />
          ))
        : [0, 1, 2].map((i) => (
            <rect
              key={i}
              x={strip.x + 4 + i * 20}
              y={strip.y + 2.5}
              width="16"
              height="4"
              rx="2"
              fill={i === 0 ? "var(--ink)" : "var(--faint)"}
              opacity={i === 0 ? 0.8 : 0.35}
            />
          ))}
    </svg>
  );
}

const TAB_POSITIONS: { id: "top" | "bottom" | "left" | "right"; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
];

/** Text settings are not typed into a form — they live in the config file. */
function OpenConfig() {
  return (
    <button className="btn btn-sm" onClick={() => void api.openSettings().catch(() => {})}>
      Open Config
    </button>
  );
}

/** What a desktop notification looks like, drawn in the current palette so the
 *  page is showing the thing rather than describing it. */
function NotificationPreview({ theme }: { theme: Theme }) {
  const dark = theme.mode === "dark";
  const [a, b] = theme.colors;
  const skin = dark
    ? { win: "#15171a", card: "#1f2226", line: "#343a40", ink: "#e7e9ec", faint: "#8b929a" }
    : { win: "#f2efe8", card: "#ffffff", line: "#d8d2c4", ink: "#1d1c19", faint: "#8a857a" };
  return (
    <svg className="notify-preview" viewBox="0 0 240 84" role="img" aria-label="A desktop notification from Typecode">
      <rect width="240" height="84" rx="10" fill={skin.win} />
      {/* a hint of the desktop behind it */}
      <circle cx="26" cy="70" r="22" fill={a} opacity=".07" />
      <circle cx="214" cy="14" r="16" fill={b} opacity=".08" />

      <rect x="16" y="13" width="208" height="58" rx="13" fill={skin.card} stroke={skin.line} />
      <rect x="27" y="24" width="16" height="16" rx="5" fill={a} />
      <rect x="31" y="28" width="8" height="3" rx="1.5" fill={skin.win} opacity=".9" />
      <rect x="31" y="33" width="5" height="2.5" rx="1.2" fill={skin.win} opacity=".6" />

      <text x="52" y="31" fill={skin.ink} fontSize="9.5" fontWeight="600" fontFamily="inherit">
        Typecode
      </text>
      <text x="211" y="31" fill={skin.faint} fontSize="7.5" textAnchor="end" fontFamily="inherit">
        now
      </text>
      <text x="52" y="44" fill={skin.ink} fontSize="8.5" fontFamily="inherit">
        Typecode finished the task
      </text>
      <text x="52" y="56" fill={skin.faint} fontSize="7.5" fontFamily="inherit">
        3 files changed · 12s
      </text>
    </svg>
  );
}

/** One list of sounds: playing one chooses it, so you hear before you decide. */
function SoundPicker({
  value,
  sounds,
  onPick,
}: {
  value: string;
  sounds: typeof SUCCESS_SOUNDS;
  onPick: (id: string) => void;
}) {
  return (
    <div className="sound-grid" role="radiogroup" aria-label="Sound">
      {sounds.map((sound) => (
        <button
          key={sound.id}
          type="button"
          role="radio"
          aria-checked={sound.id === value}
          className={`sound-item${sound.id === value ? " on" : ""}`}
          onClick={() => {
            onPick(sound.id);
            playSound(sound.id);
          }}
        >
          <span className="sound-play" aria-hidden="true">
            ▶
          </span>
          <span className="sound-name">{sound.name}</span>
          {sound.id === value ? (
            <span className="sound-check" aria-hidden="true">
              ✓
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/** The app's own switch, for settings that are simply on or off. */
function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`switch${on ? " on" : ""}`}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  );
}

/** A miniature of the app in one palette. A theme's name tells you nothing;
 *  the swatches tell you barely more. This shows the surface, the lines, and
 *  where the first three accents actually land. */
function ThemePreview({ theme }: { theme: Theme }) {
  const dark = theme.mode === "dark";
  const [a, b, c] = theme.colors;
  const skin = dark
    ? { win: "#15171a", side: "#1b1e23", line: "#3a4046", ink: "#e7e9ec" }
    : { win: "#f7f5ef", side: "#efebe2", line: "#d5cfc1", ink: "#1d1c19" };
  return (
    <svg className="theme-preview" viewBox="0 0 96 62" aria-hidden="true">
      <rect width="96" height="62" rx="6" fill={skin.win} />
      <rect x="0" y="11" width="26" height="51" fill={skin.side} />
      <circle cx="6" cy="5.5" r="1.4" fill={skin.line} />
      <circle cx="10.5" cy="5.5" r="1.4" fill={skin.line} />
      <circle cx="15" cy="5.5" r="1.4" fill={skin.line} />
      {/* the chosen row in the rail, carrying the first accent */}
      <rect x="4" y="16" width="18" height="6" rx="2" fill={a} opacity=".22" />
      <rect x="4" y="18" width="1.6" height="2" rx=".8" fill={a} />
      <rect x="8" y="18" width="10" height="2" rx="1" fill={skin.ink} opacity=".72" />
      <rect x="8" y="26.5" width="12" height="1.8" rx=".9" fill={skin.line} />
      <rect x="8" y="31.5" width="9" height="1.8" rx=".9" fill={skin.line} />
      <rect x="8" y="36.5" width="11" height="1.8" rx=".9" fill={skin.line} />
      {/* the page: a title, three lines, a button and two marks */}
      <rect x="32" y="17" width="30" height="3.4" rx="1.7" fill={skin.ink} opacity=".78" />
      <rect x="32" y="26" width="46" height="2" rx="1" fill={skin.line} />
      <rect x="32" y="31" width="38" height="2" rx="1" fill={skin.line} />
      <rect x="32" y="36" width="42" height="2" rx="1" fill={skin.line} />
      <rect x="32" y="45" width="17" height="6" rx="3" fill={a} />
      <rect x="52" y="46" width="5" height="4" rx="2" fill={b} />
      <rect x="59.5" y="46" width="5" height="4" rx="2" fill={c} />
      <rect x=".5" y=".5" width="95" height="61" rx="5.5" fill="none" stroke={skin.line} />
    </svg>
  );
}

const GROUP_ORDER: { id: string; label: string; icon: IconName }[] = [
  { id: "app", label: "App", icon: "app" },
  { id: "customize", label: "Customize", icon: "sliders" },
  { id: "model", label: "Model", icon: "chip" },
  { id: "work", label: "Work", icon: "lock" },
  { id: "server", label: "Server", icon: "server" },
  { id: "about", label: "About", icon: "info" },
];

/** Settings search: the label, or a word someone would actually type. */
function matchesSetting(item: (typeof NAV)[number], q: string): boolean {
  if (!q) return true;
  return `${item.label} ${item.words}`.toLowerCase().includes(q);
}

export default function Settings({
  engine,
  base,
  theme,
  onTheme,
  layout,
  onLayout,
  showPip,
  onShowPip,
  art,
  onArt,
  artOptions,
  onArtOptions,
  showHints,
  onShowHints,
  tabbar,
  onTabbar,
  tabbarCollapsed,
  onTabbarCollapsed,
  fontSans,
  onFontSans,
  fontAccent,
  onFontAccent,
  initialSection = "general",
  onModels,
  onSignIn,
  onOnline,
}: {
  engine: EngineState;
  base: string;
  theme: string;
  onTheme: (id: string) => void;
  layout: string;
  onLayout: (id: string) => void;
  showPip: boolean;
  onShowPip: (on: boolean) => void;
  art: boolean;
  onArt: (on: boolean) => void;
  artOptions: BackdropOptions;
  onArtOptions: (next: BackdropOptions) => void;
  showHints: boolean;
  onShowHints: (on: boolean) => void;
  tabbar: string;
  onTabbar: (where: string) => void;
  tabbarCollapsed: boolean;
  onTabbarCollapsed: (on: boolean) => void;
  fontSans: string;
  onFontSans: (id: string) => void;
  fontAccent: string;
  onFontAccent: (id: string) => void;
  initialSection?: Section;
  onModels: () => void;
  onSignIn: () => void;
  onOnline: () => void;
}) {
  const { models, reload } = useModels();
  const provider = models?.provider ?? {
    kind: engine.config?.kind ?? "ollama",
    url: engine.config?.url ?? "",
    model: engine.config?.model ?? "",
  };

  const [section, setSection] = useState<Section>(initialSection);
  const [navQuery, setNavQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ app: true, customize: false, model: true });
  const [kind, setKind] = useState(provider.kind);
  const [purl, setPurl] = useState(provider.url);
  const [model, setModel] = useState(provider.model);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<{ ok: boolean; text: string } | null>(null);
  /** Model lists per endpoint, keyed by choice. Held in a ref so switching
   *  back to a choice is instant and never re-asks the network. */
  const discovered = useRef(new Map<string, ModelProbe | "loading">());
  const [, setDiscoveryTick] = useState(0);
  const [discoveryReload, setDiscoveryReload] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [permRules, setPermRules] = useState<{ tool: string; project: string }[]>([]);
  const [nerd, setNerdState] = useState(() => localStorage.getItem("typecode.nerd") === "1");
  const [account, setAccount] = useState<{ handle?: string; login: string; provider: string } | null>(null);
  const [accountKnown, setAccountKnown] = useState(false);
  const [updateState, setUpdateState] = useState<"idle" | "checking" | "latest" | "ready" | "error">("idle");
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const [notifyOn, setNotifyOn] = useState(() => desktopNotificationsOn());
  const [successSound, setSuccessSoundState] = useState(() => chosenSuccessSound());
  const [failureSound, setFailureSoundState] = useState(() => chosenFailureSound());
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [servers, setServers] = useState<DevServer[] | null>(null);
  const [googleNote, setGoogleNote] = useState<string | null>(null);
  const updaterRef = useRef<{ downloadAndInstall: () => Promise<void> } | null>(null);
  const inTauri = isTauri();
  const [customThemes, setCustomThemes] = useState<Theme[]>(() => loadCustomThemes());
  const [customName, setCustomName] = useState("");
  const [customMode, setCustomMode] = useState<"dark" | "light">(() => themeById(theme)?.mode ?? "dark");
  const [customColors, setCustomColors] = useState<string[]>(() => [...(themeById(theme)?.colors ?? BUILTIN_THEMES[0].colors)]);
  const [customNote, setCustomNote] = useState<string | null>(null);

  // Connecting a model elsewhere — the catalogue, the palette — leaves this
  // page showing whatever was saved when it mounted. Follow the engine.
  useEffect(() => {
    setKind(provider.kind);
    setPurl(provider.url);
    setModel(provider.model);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider.kind, provider.url, provider.model]);

  useEffect(() => {
    void checkUpdates(false);
    // A launch check stays quiet unless there is something to install.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void api
      .permissions()
      .then((r) => setPermRules(r.rules))
      .catch(() => {});
  }, []);

  useEffect(() => {
    void api
      .auth()
      .then((r) => setAccount(r.account ? { handle: r.account.handle, login: r.account.login, provider: r.account.provider } : null))
      .catch(() => {})
      .finally(() => setAccountKnown(true));
  }, []);

  // Serve reads the engine's own registry; there is nothing to cache.
  useEffect(() => {
    if (section !== "serve") return;
    void api
      .servers()
      .then((r) => setServers(r.servers))
      .catch(() => setServers([]));
  }, [section]);

  /** Ask the update endpoint once. Quietly on launch, loudly from the button. */
  async function checkUpdates(loud = true) {
    if (!inTauri) {
      if (loud) setUpdateNote("Updates are checked inside the desktop app.");
      return;
    }
    if (loud) setUpdateState("checking");
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const found = await check();
      if (!found) {
        if (loud) {
          setUpdateState("latest");
          setUpdateNote("No newer build yet.");
        }
        return;
      }
      updaterRef.current = found;
      setUpdateVersion(found.version);
      setUpdateState("ready");
      setUpdateNote(`Version ${found.version} is available.`);
    } catch (err) {
      if (loud) {
        setUpdateState("error");
        setUpdateNote(err instanceof Error ? err.message : "Could not reach the update service.");
      }
    }
  }

  async function installUpdate() {
    const updater = updaterRef.current;
    if (!updater) return;
    setUpdateState("checking");
    setUpdateNote("Downloading the update…");
    try {
      await updater.downloadAndInstall();
      setUpdateState("ready");
      setUpdateNote("Installed. Quit and open Typecode again to finish.");
    } catch (err) {
      setUpdateState("error");
      setUpdateNote(err instanceof Error ? err.message : "The update did not install.");
    }
  }

  function setNerd(on: boolean) {
    setNerdState(on);
    localStorage.setItem("typecode.nerd", on ? "1" : "0");
    window.dispatchEvent(new Event("typecode:nerd"));
  }

  async function clearPermissions() {
    try {
      await api.clearPermissions();
      setPermRules([]);
    } catch {
      /* the list stays as it was */
    }
  }

  async function applyProvider() {
    setBusy(true);
    setNote(null);
    setProbe(null);
    try {
      await api.setProvider({ kind, url: purl, model, apiKey: apiKey || undefined });
      setApiKey("");
      // The endpoint has changed under it, so its model list is no longer known.
      discovered.current.clear();
      setDiscoveryReload((n) => n + 1);
      reload();
      engine.refresh();
      // The context dial and the model chip read engine.models, so refresh that
      // cache too — otherwise they keep the previous model's window.
      engine.reloadModels();
      setNote("Saved.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** One real turn, so "reachable" is a measurement and not a guess. */
  async function checkEndpoint() {
    setTesting(true);
    setProbe(null);
    try {
      const t = await api.testModel();
      setProbe({ ok: true, text: `replied in ${t.ms} ms` });
    } catch (e) {
      setProbe({ ok: false, text: probeMessage(e instanceof Error ? e.message : String(e)) });
    } finally {
      setTesting(false);
    }
  }

  /** Switching endpoint moves the address with it — but only while it is still
   *  whatever the last choice implied, so a custom gateway is never lost. A
   *  model from the old family is cleared, since no endpoint serves it. */
  function pickKind(next: string) {
    const was = KINDS.find((k) => k.id === kind)?.url ?? "";
    const now = KINDS.find((k) => k.id === next)?.url ?? "";
    setKind(next);
    if (!purl || purl === was) setPurl(now);
    // A model id from the other side of the fence is not served by this one:
    // local tags and hosted ids never overlap, and the catalogue knows the
    // families within the hosted side.
    const entry = models?.catalog?.models.find((m) => m.id === model);
    const owner = entry ? models?.catalog?.brands.find((b) => b.id === entry.brand) : undefined;
    const crossed = (kind === "ollama") !== (next === "ollama");
    if (crossed || (owner && owner.kind !== next)) setModel("");
    setNote(null);
  }

  async function resetEverything() {
    try {
      await api.clearAll();
      setConfirmReset(false);
      setNote("All projects cleared.");
      engine.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  }

  const navTerm = navQuery.trim().toLowerCase();
  const shownNav = NAV.filter((item) => matchesSetting(item, navTerm));
  // Updates sits outside the list because it is the app reporting on itself,
  // but a search should still be able to find it.
  const showUpdates = !navTerm || "updates".includes(navTerm);

  const modelOnline = (models?.models.length ?? 0) > 0;
  // A live list that doesn't include the saved model means this endpoint is up
  // but what Pip is pointed at isn't there — worth saying before a turn fails.
  const savedListed = (models?.models.length ?? 0) === 0 || (models?.models ?? []).includes(provider.model);
  // "reachable" is a guess from the model list; a test is a measurement. Once
  // one has run, it wins until something is saved.
  const reachable = probe ? probe.ok : modelOnline && savedListed;
  // Nothing to save unless something actually differs from what the engine has.
  const providerDirty =
    kind !== provider.kind || purl !== provider.url || model !== provider.model || apiKey !== "";

  // A measurement belongs to the endpoint it was taken on, and a "saved" note
  // belongs to the values that were saved. Editing anything retires both.
  useEffect(() => {
    if (!providerDirty) return;
    setProbe(null);
    setNote(null);
  }, [providerDirty]);

  /** The address the chosen endpoint resolves to — typed, or its default. */
  const targetUrl = (purl || KINDS.find((k) => k.id === kind)?.url || "").replace(/\/+$/, "");
  const discoveryKey = `${kind}|${targetUrl}|${apiKey ? "key" : ""}`;
  // The chosen endpoint's own model list, so the rows don't wait for a save.
  const discoveryState = discovered.current.get(discoveryKey);
  const discovery = discoveryState && discoveryState !== "loading" ? discoveryState : null;
  const discoveryLoading = discoveryState === "loading";
  const served = discovery?.models ?? [];
  // The chosen model stays first even when the endpoint didn't list it, or it
  // would disappear from the page it is chosen on.
  const modelRows: { id: string; served: boolean }[] = [
    ...(model && !served.includes(model) ? [{ id: model, served: false }] : []),
    ...[...served].sort((a, b) => a.localeCompare(b)).map((id) => ({ id, served: true })),
  ];

  // Ask the engine what the chosen endpoint offers. This runs for the choice
  // in the form, not the saved one, so the list is there before you commit.
  useEffect(() => {
    if (!engine.online || !targetUrl) return;
    const cache = discovered.current;
    if (cache.has(discoveryKey)) {
      setDiscoveryTick((n) => n + 1);
      return;
    }
    // Held back a beat so typing an address doesn't fire a request per key.
    const timer = setTimeout(() => {
      cache.set(discoveryKey, "loading");
      setDiscoveryTick((n) => n + 1);
      void api
        .probeModels({ kind, url: targetUrl, apiKey: apiKey || undefined })
        .then((r) => cache.set(discoveryKey, r))
        .catch((e) =>
          cache.set(discoveryKey, {
            ok: false,
            models: [],
            usedKey: false,
            ms: 0,
            error: e instanceof Error ? e.message : String(e),
          }),
        )
        .finally(() => setDiscoveryTick((n) => n + 1));
    }, 350);
    return () => clearTimeout(timer);
  }, [discoveryKey, kind, targetUrl, apiKey, engine.online, discoveryReload]);
  const darkThemes = [...BUILTIN_THEMES.filter((t) => t.mode === "dark"), ...customThemes.filter((t) => t.mode === "dark")];
  const lightThemes = [...BUILTIN_THEMES.filter((t) => t.mode === "light"), ...customThemes.filter((t) => t.mode === "light")];

  // The theme being built, so its preview updates as the colours change.
  const draftTheme: Theme = {
    id: "draft",
    name: customName.trim() || "Untitled",
    mode: customMode,
    colors: customColors.slice(0, 5),
    ember: customColors[0],
    custom: true,
  };

  function saveCustomTheme() {
    const name = customName.trim();
    if (!name) return;
    const id = `custom-${slug(name)}-${Date.now().toString(36)}`;
    const t: Theme = {
      id,
      name,
      mode: customMode,
      colors: customColors.slice(0, 5),
      ember: customColors[0],
      custom: true,
    };
    const next = [...loadCustomThemes(), t];
    saveCustomThemes(next);
    setCustomThemes(next);
    onTheme(id);
    setCustomName("");
    setCustomNote(`“${name}” saved.`);
  }

  function deleteCustomTheme(id: string) {
    const next = loadCustomThemes().filter((t) => t.id !== id);
    saveCustomThemes(next);
    setCustomThemes(next);
    if (theme === id) onTheme("ember");
  }

  return (
    <div className="settings-view">
      <div className="sp-surface">
        <aside className="sp-rail">
          <label className="sp-search">
            <Ic name="search" />
            <input
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setNavQuery("");
              }}
              placeholder="Search settings"
              aria-label="Search settings"
              spellCheck={false}
            />
          </label>

          <nav className="sp-groups" aria-label="Settings">
            {navTerm ? (
              // A search flattens the tree: the matches are the answer.
              <div className="sp-items">
                {shownNav.map((item) => (
                  <RailItem key={item.id} item={item} active={section === item.id} onSelect={setSection} />
                ))}
              </div>
            ) : (
              GROUP_ORDER.map((group) => {
                const items = shownNav.filter((item) => item.group === group.id);
                if (!items.length) return null;
                const open = !!expanded[group.id];
                return (
                  <div className="sp-group" key={group.id}>
                    <button
                      className="sp-summary"
                      type="button"
                      aria-expanded={open}
                      onClick={() => setExpanded((cur) => ({ ...cur, [group.id]: !cur[group.id] }))}
                    >
                      <Ic name={group.icon} />
                      <span>{group.label}</span>
                      <span className={`sp-chevron${open ? " on" : ""}`} aria-hidden="true" />
                    </button>
                    {open ? (
                      <div className="sp-items">
                        {items.map((item) => (
                          <RailItem key={item.id} item={item} active={section === item.id} onSelect={setSection} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </nav>
          {navTerm && !shownNav.length && !showUpdates ? (
            <p className="sp-empty">Nothing matches “{navQuery.trim()}”.</p>
          ) : null}

          {showUpdates ? (
            <div className="sp-rail-end">
              <button
                className={`sp-item${section === "updates" ? " on" : ""}`}
                aria-current={section === "updates" ? "page" : undefined}
                onClick={() => setSection("updates")}
              >
                <Ic name="download" />
                <span>Updates</span>
              </button>
            </div>
          ) : null}
        </aside>

        <div className="sp-column">
          <h2 className="sp-title">{TITLES[section]}</h2>

          {section === "general" ? (
            <>
              <section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>{account ? `@${account.handle ?? account.login}` : "Not signed in"}</h4>
                    <p>
                      {account
                        ? `Signed in with ${account.provider === "github" ? "GitHub" : account.provider === "google" ? "Google" : account.provider} on this machine.`
                        : "Signing in gives you a handle, which is what a Porch needs. Everything else works without it."}
                    </p>
                  </div>
                  {account ? (
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        void api.authSignOut().then(() => {
                          setAccount(null);
                          onSignIn();
                        });
                      }}
                    >
                      Sign out
                    </button>
                  ) : accountKnown ? (
                    <button className="btn btn-sm" onClick={onSignIn}>
                      Sign in
                    </button>
                  ) : null}
                </div>

                <details className="settings-details">
                  <summary>Google client</summary>
                  <p className="settings-desc" style={{ marginTop: 10 }}>
                    A Desktop app client needs only its id. A Web application client also needs its secret,
                    which stays on this machine. Both live in <code>settings.json</code> under{" "}
                    <code>auth.google</code>.
                  </p>
                  <div className="settings-actions">
                    <OpenConfig />
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        setGoogleNote("Checking…");
                        void api
                          .googleCheck()
                          .then((r) => setGoogleNote(r.message))
                          .catch((err) => setGoogleNote(err instanceof Error ? err.message : "Could not check."));
                      }}
                    >
                      Check the client
                    </button>
                    {googleNote ? <span className="settings-note">{googleNote}</span> : null}
                  </div>
                </details>
              </section>

              <section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>Current theme</h4>
                    <p>The palette for every surface in the app.</p>
                  </div>
                  <button className="btn btn-sm" onClick={() => setSection("theme")}>
                    Change theme
                  </button>
                </div>
                <div className="current-theme">
                  <ThemePreview theme={themeById(theme) ?? BUILTIN_THEMES[0]} />
                  <div className="current-theme-text">
                    <span className="current-theme-name">{themeById(theme)?.name ?? theme}</span>
                    <span className="theme-card-colors" aria-hidden="true">
                      {(themeById(theme)?.colors ?? BUILTIN_THEMES[0].colors).slice(0, 5).map((c, i) => (
                        <i key={`${theme}-${i}`} style={{ background: c }} />
                      ))}
                    </span>
                  </div>
                </div>
              </section>

              <section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>System prompt</h4>
                    <p>
                      Sent with every chat, after the built-in rules. It lives in <code>settings.json</code>{" "}
                      under <code>chat.systemPrompt</code>.
                    </p>
                  </div>
                  <OpenConfig />
                </div>
                <p className="settings-note">
                  The rule against guessing and falsifying information is always on, whatever you write there.
                </p>
              </section>

              <section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>Show the numbers</h4>
                    <p>Tokens, speed, cost and the context percentage under each answer.</p>
                  </div>
                  <Switch on={nerd} onChange={setNerd} label="Show the numbers" />
                </div>
              </section>

              <section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>Projects folder</h4>
                    <p>Where Typecode keeps the projects it builds.</p>
                  </div>
                </div>
                <div className="path-row">
                  <Ic name="folder" />
                  <span className="path-text">{engine.config?.workspace || "not known yet"}</span>
                  <button
                    className="btn-icon"
                    title="Copy the path"
                    aria-label="Copy the path"
                    onClick={() => {
                      void navigator.clipboard.writeText(engine.config?.workspace ?? "");
                      setCopiedPath(true);
                      window.setTimeout(() => setCopiedPath(false), 1400);
                    }}
                  >
                    {copiedPath ? "✓" : <Ic name="copy" />}
                  </button>
                  <button
                    className="btn-icon"
                    title="Show in Finder"
                    aria-label="Show in Finder"
                    disabled={!engine.config?.workspace}
                    onClick={() => void api.revealPath(engine.config?.workspace ?? "")}
                  >
                    <Ic name="external" />
                  </button>
                </div>
              </section>

              <section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>Clear all projects</h4>
                    <p>Projects, requests and the timeline live on this machine. Clearing them cannot be undone.</p>
                  </div>
                  {confirmReset ? (
                    <div className="settings-inline">
                      <button className="btn btn-sm" onClick={() => setConfirmReset(false)}>
                        Cancel
                      </button>
                      <button className="btn btn-sm" style={{ color: "var(--ember)" }} onClick={() => void resetEverything()}>
                        Clear everything
                      </button>
                    </div>
                  ) : (
                    <button className="btn btn-sm" onClick={() => setConfirmReset(true)}>
                      Clear all projects
                    </button>
                  )}
                </div>
              </section>
            </>
          ) : null}
          {section === "type" ? (
<section className="settings-section">
                <p className="settings-desc">Two faces: one for the interface, one for headings.</p>
                <div className="settings-grid">
                  <label className="settings-field">
                    <span>Interface</span>
                    <select
                      className="input select"
                      value={fontSans}
                      onChange={(e) => onFontSans(e.target.value)}
                      aria-label="Interface font"
                    >
                      {SANS_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="settings-field">
                    <span>Headings</span>
                    <select
                      className="input select"
                      value={fontAccent}
                      onChange={(e) => onFontAccent(e.target.value)}
                      aria-label="Heading font"
                    >
                      {ACCENT_FONTS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>
          ) : null}

          {section === "art" ? (
<section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>The pixel backdrop</h4>
                    <p>The start screen cycles colour scenes behind the prompt. Turn it off for a plain page.</p>
                  </div>
                  <Switch on={art} onChange={onArt} label="The pixel backdrop" />
                </div>

                {art ? (
                  <>
                    <label className="art-slider">
                      <span>
                        Brightness <b>{Math.round(artOptions.brightness * 100)}%</b>
                      </span>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={artOptions.brightness}
                        onChange={(e) => onArtOptions({ ...artOptions, brightness: Number(e.target.value) })}
                        aria-label="Backdrop brightness"
                      />
                    </label>

                    <label className="art-slider">
                      <span>
                        Hold each scene <b>{(artOptions.hold / 1000).toFixed(1)}s</b>
                      </span>
                      <input
                        type="range"
                        min={2000}
                        max={15000}
                        step={500}
                        value={artOptions.hold}
                        onChange={(e) => onArtOptions({ ...artOptions, hold: Number(e.target.value) })}
                        aria-label="Seconds per scene"
                      />
                    </label>

                    <div className="settings-grid" style={{ marginTop: 16 }}>
                      <label className="settings-field">
                        <span>Detail</span>
                        <select
                          className="input select"
                          value={artOptions.detail}
                          onChange={(e) => onArtOptions({ ...artOptions, detail: Number(e.target.value) })}
                          aria-label="Backdrop detail"
                        >
                          <option value={192}>Coarse · 192 cells</option>
                          <option value={288}>Medium · 288 cells</option>
                          <option value={384}>Fine · 384 cells</option>
                        </select>
                      </label>
                      <label className="settings-field">
                        <span>Motion</span>
                        <select
                          className="input select"
                          value={artOptions.still ? "still" : "live"}
                          onChange={(e) => onArtOptions({ ...artOptions, still: e.target.value === "still" })}
                          aria-label="Backdrop motion"
                        >
                          <option value="live">Animate</option>
                          <option value="still">Still frame</option>
                        </select>
                      </label>
                    </div>

                    <div className="art-scenes">
                      <span className="art-scenes-label">Scenes in the rotation</span>
                      {BACKDROP_SCENES.map((scene) => {
                        const on = !artOptions.scenes.length || artOptions.scenes.includes(scene.slug);
                        return (
                          <label key={scene.slug} className="settings-check">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => {
                                const all = BACKDROP_SCENES.map((s) => s.slug);
                                const current = artOptions.scenes.length ? artOptions.scenes : all;
                                const next = current.includes(scene.slug)
                                  ? current.filter((s) => s !== scene.slug)
                                  : [...current, scene.slug];
                                // never leave the rotation empty
                                onArtOptions({ ...artOptions, scenes: next.length ? next : all });
                              }}
                            />
                            {scene.name}
                          </label>
                        );
                      })}
                      {artOptions.scenes.length === BACKDROP_SCENES.length ? (
                        <span className="settings-note">All four play.</span>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </section>
          ) : null}

          {section === "start" ? (
<section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>Shortcut hints</h4>
                    <p>The row under the prompt: new tab, open a repo, online, start a porch.</p>
                  </div>
                  <Switch on={showHints} onChange={onShowHints} label="Shortcut hints" />
                </div>
                <div className="settings-row">
                  <div>
                    <h4>Prompt placeholder</h4>
                    <p>
                      The grey text in the empty prompt. It lives in <code>settings.json</code> under{" "}
                      <code>chat.startPlaceholder</code>.
                    </p>
                  </div>
                  <OpenConfig />
                </div>
              </section>
          ) : null}

          {section === "theme" ? (
            <section className="settings-section">
              <div className="theme-grid">
                {[...darkThemes, ...lightThemes].map((t) => (
                  <button
                    key={t.id}
                    className={`theme-card${theme === t.id ? " on" : ""}`}
                    aria-pressed={theme === t.id}
                    onClick={() => onTheme(t.id)}
                  >
                    <ThemePreview theme={t} />
                    <span className="theme-card-foot">
                      <span className="theme-card-name">{t.name}</span>
                      {theme === t.id ? (
                        <span className="theme-card-check" aria-hidden="true">
                          ✓
                        </span>
                      ) : null}
                    </span>
                    <span className="theme-card-colors" aria-hidden="true">
                      {t.colors.slice(0, 5).map((c, i) => (
                        <i key={`${t.id}-${i}`} style={{ background: c }} />
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {section === "layout" ? (
<section className="settings-section">
                <p className="settings-desc">Same data, three ways to hold it. Changes are live.</p>
                <div className="settings-layouts">
                  {LAYOUTS.map((l) => (
                    <button
                      key={l.id}
                      className={`settings-layout${layout === l.id ? " on" : ""}`}
                      onClick={() => onLayout(l.id)}
                    >
                      <strong>{l.name}</strong>
                      <span>{l.note}</span>
                    </button>
                  ))}
                </div>

                <div className="settings-row" style={{ marginTop: 26 }}>
                  <div>
                    <h4>Tab bar</h4>
                    <p>Where the open tabs live. On a side, the strip becomes a sidebar.</p>
                  </div>
                </div>
                <div className="tabbar-choices" role="radiogroup" aria-label="Tab bar position">
                  {TAB_POSITIONS.map((choice) => (
                    <button
                      key={choice.id}
                      type="button"
                      role="radio"
                      aria-checked={tabbar === choice.id}
                      className={`tabbar-choice${tabbar === choice.id ? " on" : ""}`}
                      onClick={() => onTabbar(choice.id)}
                    >
                      <TabbarPreview where={choice.id} />
                      <span className="tabbar-choice-foot">
                        <span className="tabbar-choice-name">{choice.label}</span>
                        {tabbar === choice.id ? (
                          <span className="theme-card-check" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ))}
                </div>

                {tabbar === "left" || tabbar === "right" ? (
                  <div className="settings-row">
                    <div>
                      <h4>Folded sidebar</h4>
                      <p>Keep the tabs as icons, and unfold them when you need the names.</p>
                    </div>
                    <Switch on={tabbarCollapsed} onChange={onTabbarCollapsed} label="Fold the tab sidebar" />
                  </div>
                ) : null}
              </section>
          ) : null}

          {section === "mascot" ? (
<section className="settings-section">
                <div className="settings-row">
                  <div>
                    <h4>Pip on the prompt bar</h4>
                    <p>Reacts while it works and plays when nothing is happening.</p>
                  </div>
                  <Switch on={showPip} onChange={onShowPip} label="Pip on the prompt bar" />
                </div>
              </section>
          ) : null}

          {section === "themes" ? (
<section className="settings-section">
                <p className="settings-desc">
                  Five accent colours, saved on this machine. Pick a dark or paper surface and name it.
                </p>
                <div className="custom-theme">
                  <div className="custom-row">
                    <input
                      className="input"
                      placeholder="Theme name"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      aria-label="Theme name"
                    />
                    <div className="custom-mode" role="group" aria-label="Theme mode">
                      <button className={customMode === "dark" ? "on" : ""} onClick={() => setCustomMode("dark")}>
                        Dark
                      </button>
                      <button className={customMode === "light" ? "on" : ""} onClick={() => setCustomMode("light")}>
                        Light
                      </button>
                    </div>
                  </div>
                  <div className="custom-build">
                    <div className="custom-build-left">
                      <div className="custom-colors">
                        {customColors.map((c, i) => (
                          <label key={i}>
                            <input
                              type="color"
                              value={c}
                              onChange={(e) =>
                                setCustomColors((cur) => cur.map((x, n) => (n === i ? e.target.value : x)))
                              }
                              aria-label={`Accent ${i + 1}`}
                            />
                            <span>{i + 1}</span>
                          </label>
                        ))}
                      </div>
                      <div className="settings-inline">
                        <button className="btn btn-primary btn-sm" onClick={saveCustomTheme} disabled={!customName.trim()}>
                          Save theme
                        </button>
                        {customNote ? <span className="settings-note">{customNote}</span> : null}
                      </div>
                    </div>
                    <div className="custom-preview">
                      <ThemePreview theme={draftTheme} />
                    </div>
                  </div>
                </div>

                {customThemes.length ? (
                  <div className="custom-list">
                    {customThemes.map((t) => (
                      <div className="custom-item" key={t.id}>
                        <ThemePreview theme={t} />
                        <span>{t.name}</span>
                        <button className="btn-icon" onClick={() => deleteCustomTheme(t.id)} aria-label={`Delete ${t.name}`}>
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>
          ) : null}

          {section === "advanced" ? (
            <section className="settings-section">
              <div className="settings-row">
                <div>
                  <h4>Config file</h4>
                  <p>
                    Appearance, the system prompt and the model endpoint, as JSON. The controls in this tab
                    write the same keys, so either way works.
                  </p>
                </div>
                <OpenConfig />
              </div>
              <p className="settings-note">~/.config/ptype/settings.json</p>
            </section>
          ) : null}

          {section === "provider" ? (
            <>
              {/* What Pip is pointed at, and whether it answers. Everything
                  below this changes it; this line reports on it. */}
              <section className="settings-section">
                <div className="endpoint">
                  <div className="endpoint-main">
                    <span className="endpoint-model">{provider.model || "No model chosen"}</span>
                    <span className="endpoint-where">
                      {kindLabel(provider.kind)} · {provider.url || "no address"}
                      {models?.contextLength ? ` · ${Math.round(models.contextLength / 1000)}k context` : ""}
                    </span>
                  </div>
                  <div className="endpoint-check">
                    <span className="endpoint-state">
                      {reachable ? (
                        <span className="status-dot" aria-hidden="true" />
                      ) : (
                        <span className="status-x" aria-hidden="true">
                          ✕
                        </span>
                      )}
                      {testing
                        ? "testing…"
                        : !engine.online
                          ? "engine offline"
                          : probe
                            ? probe.ok
                              ? probe.text
                              : "not answering"
                            : modelOnline && !savedListed
                              ? "model not listed"
                              : modelOnline
                                ? "reachable"
                                : "not answering"}
                    </span>
                    <button className="btn btn-sm" disabled={testing || !engine.online} onClick={() => void checkEndpoint()}>
                      Test
                    </button>
                  </div>
                </div>
                {probe && !probe.ok ? <p className="endpoint-error">{probe.text}</p> : null}
              </section>

              <section className="settings-section">
                <div className="settings-field">
                  <span>Runs on</span>
                  <div className="settings-seg endpoint-seg" role="group" aria-label="Where the model runs">
                    {KINDS.map((k) => (
                      <button key={k.id} className={k.id === kind ? "on" : ""} onClick={() => pickKind(k.id)}>
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="settings-field" style={{ marginTop: 18 }}>
                  <span>Model</span>
                  <div className="model-list" role="radiogroup" aria-label="Models this endpoint offers">
                    {discoveryLoading ? <p className="model-note">Looking for models…</p> : null}
                    {discovery && !discovery.ok ? (
                      <p className="model-note">
                        {probeMessage(discovery.error ?? "", discovery.usedKey)}
                        <span className="model-via">{targetUrl}</span>
                      </p>
                    ) : null}
                    {(discoveryLoading ? [] : modelRows).map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        role="radio"
                        aria-checked={row.id === model}
                        className={`model-row${row.id === model ? " on" : ""}`}
                        onClick={() => setModel(row.id)}
                      >
                        {row.served ? (
                          <span className="status-dot" aria-hidden="true" />
                        ) : (
                          <span className="status-x" aria-hidden="true">
                            ✕
                          </span>
                        )}
                        <span className="model-text">
                          <span className="model-name">{row.id}</span>
                          <span className="model-via">
                            via {kindService(kind)} · {targetUrl}
                          </span>
                        </span>
                        {row.id === model ? (
                          <span className="model-check" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </button>
                    ))}
                    {!discoveryLoading && !modelRows.length && (!discovery || discovery.ok) ? (
                      <p className="model-note">
                        {engine.online
                          ? "No models to pick from — type an id, or browse the catalogue."
                          : "The engine is not running, so there is nothing to ask."}
                      </p>
                    ) : null}
                  </div>

                  <div className="settings-row">
                    <div>
                      <h4>Another model</h4>
                      <p>Browse the catalogue for a family and size this endpoint doesn't list.</p>
                    </div>
                    <button className="btn btn-sm" onClick={onModels}>
                      Catalogue
                    </button>
                  </div>
                </div>

                <div className="settings-row">
                    <div>
                      <h4>Address and key</h4>
                      <p>
                        {provider.url || "No address yet"} — both live in <code>settings.json</code> under{" "}
                        <code>model</code>.
                      </p>
                    </div>
                    <OpenConfig />
                  </div>

                <div className="settings-actions">
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={busy || !providerDirty || !model}
                    onClick={() => void applyProvider()}
                  >
                    {busy ? "Saving…" : "Save"}
                  </button>
                  {note ? <span className="settings-note">{note}</span> : null}
                </div>
              </section>
            </>
          ) : null}

          {section === "notifications" ? (
            <>
              <section className="settings-section">
                <NotificationPreview theme={themeById(theme) ?? BUILTIN_THEMES[0]} />
                <div className="settings-row" style={{ marginTop: 18 }}>
                  <div>
                    <h4>Desktop notifications</h4>
                    <p>
                      A banner when a turn finishes or fails while Typecode is in the background. The
                      window never interrupts you for a notification.
                    </p>
                  </div>
                  <Switch
                    on={notifyOn}
                    label="Desktop notifications"
                    onChange={(on) => {
                      setNotifyOn(on);
                      setDesktopNotifications(on);
                    }}
                  />
                </div>
              </section>

              <section className="settings-section">
                <h4 className="settings-title">Success sound</h4>
                <p className="settings-desc">Plays when a turn or a run finishes.</p>
                <SoundPicker
                  value={successSound}
                  sounds={SUCCESS_SOUNDS}
                  onPick={(id) => {
                    setSuccessSoundState(id);
                    setSuccessSound(id);
                  }}
                />
              </section>

              <section className="settings-section">
                <h4 className="settings-title">Failure sound</h4>
                <p className="settings-desc">Plays when a turn or a run fails.</p>
                <SoundPicker
                  value={failureSound}
                  sounds={FAILURE_SOUNDS}
                  onPick={(id) => {
                    setFailureSoundState(id);
                    setFailureSound(id);
                  }}
                />
              </section>
            </>
          ) : null}

          {section === "permissions" ? (
            <section className="settings-section">
              <p className="settings-desc">
                Typecode asks before it runs a command, writes a file, or reaches outside this machine. What you
                saved with “Always allow” is listed here.
              </p>
              {permRules.length ? (
                <>
                  <ul className="settings-perms">
                    {permRules.map((rule) => (
                      <li key={`${rule.tool}:${rule.project}`}>
                        <span className="settings-perm-tool">{rule.tool}</span>
                        <span className="settings-note">{rule.project || "every project"}</span>
                      </li>
                    ))}
                  </ul>
                  <button className="btn btn-sm" onClick={() => void clearPermissions()}>
                    Clear saved permissions
                  </button>
                </>
              ) : (
                <p className="settings-note">Nothing saved. Typecode asks each time.</p>
              )}
            </section>
          ) : null}

          {section === "engine" ? (
            <section className="settings-section">
              <div className="settings-row">
                <div>
                  <h4>{engine.online ? "Running" : "Not running"}</h4>
                  <p>
                    {engine.online
                      ? "The ptype engine, supervised by the app and restarted if it stops."
                      : "Nothing answered on the engine address. The app keeps trying."}
                  </p>
                </div>
                <span className="settings-note">{__APP_VERSION__}</span>
              </div>
              <div className="settings-row">
                <div>
                  <h4>Address</h4>
                  <p>Loopback only. Nothing on the network reaches this port.</p>
                </div>
                <span className="settings-note">{base.replace(/^https?:\/\//, "")}</span>
              </div>
              <div className="settings-row">
                <div>
                  <h4>Engine address</h4>
                  <p>
                    Where the app looks for the engine. It lives in <code>settings.json</code> under{" "}
                    <code>engine.base</code>.
                  </p>
                </div>
                <OpenConfig />
              </div>
            </section>
          ) : null}

          {section === "serve" ? (
            <section className="settings-section">
              {servers === null ? (
                <p className="settings-note">Reading the engine…</p>
              ) : servers.length === 0 ? (
                <p className="settings-note">Nothing running. A dev server Typecode starts appears here with its port.</p>
              ) : (
                <ul className="settings-perms">
                  {servers.map((s) => (
                    <li key={s.id}>
                      <span>
                        <strong style={{ fontWeight: 500 }}>{s.label || s.projectId}</strong>
                        <span className="settings-note"> · {s.command}</span>
                      </span>
                      <span className="settings-note">{s.url?.replace(/^https?:\/\//, "") || s.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {section === "porch" ? (
            <section className="settings-section">
              <div className="settings-row">
                <div>
                  <h4>The room lives in the Online tab</h4>
                  <p>
                    Opening the Porch, the host link and who is in belong to the room, not to
                    settings.
                  </p>
                </div>
                <button className="btn btn-sm" onClick={onOnline}>
                  Open Online
                </button>
              </div>
            </section>
          ) : null}

          {section === "legal" ? <LegalDocument /> : null}

          {section === "updates" ? (
            <section className="settings-section">
              <h3>Typecode {__APP_VERSION__}</h3>
              <p className="settings-desc">
                Fixes and features arrive as a signed update, checked when the app opens.
              </p>
              <div className="settings-row">
                <div>
                  <h4>{updateState === "ready" && updateVersion ? `Version ${updateVersion} is available` : "This build"}</h4>
                  <p>{updateNote ?? "No check has run yet."}</p>
                </div>
                {updateState === "ready" && updateVersion ? (
                  <button className="btn btn-primary btn-sm" onClick={() => void installUpdate()}>
                    Install {updateVersion}
                  </button>
                ) : (
                  <button
                    className="btn btn-sm"
                    disabled={updateState === "checking" || !inTauri}
                    onClick={() => void checkUpdates(true)}
                  >
                    {updateState === "checking" ? "Checking…" : "Check for updates"}
                  </button>
                )}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
