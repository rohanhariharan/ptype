/** The palette catalogue and the person's own themes. A theme is five accent
 *  colours plus a light/dark mode; the surfaces come from the mode. */
export interface Theme {
  id: string;
  name: string;
  mode: "dark" | "light";
  colors: string[];
  ember?: string;
  custom?: boolean;
}

export const BUILTIN_THEMES: Theme[] = [
  // dark
  { id: "pixel-ink", name: "Pixel Ink", mode: "dark", colors: ["#f4f2ea", "#b7b3a9", "#ff7b59", "#827e75", "#2a2a26"], ember: "#ff7b59" },
  { id: "ember", name: "Ember", mode: "dark", colors: ["#ffb59e", "#ffe2a0", "#b7f0c8", "#a6e8ff", "#c3b8ff"] },
  { id: "aurora", name: "Aurora", mode: "dark", colors: ["#9ef0d8", "#a6e8ff", "#b7f0c8", "#8fd8ff", "#a6c8ff"] },
  { id: "sakura", name: "Sakura", mode: "dark", colors: ["#ffc2d4", "#ffe2a0", "#ffd0e0", "#c3b8ff", "#ff9ec4"] },
  { id: "tide", name: "Tide", mode: "dark", colors: ["#a6e8ff", "#b7f0c8", "#9ad0ff", "#c3b8ff", "#a6b8ff"] },
  { id: "sunset", name: "Sunset", mode: "dark", colors: ["#ffb59e", "#ffd0a0", "#ffc2d4", "#ff9ec4", "#ffb0a0"] },
  { id: "midnight", name: "Midnight", mode: "dark", colors: ["#a6c8ff", "#b0b8ff", "#8fd8ff", "#9aa0ff", "#c3b8ff"] },
  { id: "cobalt", name: "Cobalt", mode: "dark", colors: ["#6ea8ff", "#8fd8ff", "#b7f0c8", "#c3b8ff", "#9aa0ff"] },
  { id: "rosewood", name: "Rosewood", mode: "dark", colors: ["#ffb59e", "#ffc2d4", "#e8a0b0", "#c3b8ff", "#ff9ec4"] },
  { id: "moss", name: "Moss", mode: "dark", colors: ["#b7f0c8", "#d8f5b0", "#9ef0d8", "#a6e8c0", "#c8f0d8"] },
  { id: "neon", name: "Neon", mode: "dark", colors: ["#ff5bd0", "#5bffd0", "#f0ff5b", "#5bb8ff", "#b05bff"] },
  // light
  { id: "pixel", name: "Pixel", mode: "light", colors: ["#ff5b2e", "#111111", "#8b8b86", "#5b5b5b", "#f6f4ee"], ember: "#ff5b2e" },
  { id: "daylight", name: "Daylight", mode: "light", colors: ["#7cc4ff", "#9ef0d8", "#a6e8ff", "#c3b8ff", "#8fd8ff"] },
  { id: "paper", name: "Paper", mode: "light", colors: ["#d8b48a", "#e8c8a0", "#c8d8b0", "#e0b8a0", "#f0d8b8"] },
  { id: "aurora-light", name: "Aurora Light", mode: "light", colors: ["#9ef0d8", "#a6e8ff", "#b7f0c8", "#8fd8ff", "#a6c8ff"] },
  { id: "forest-light", name: "Forest Light", mode: "light", colors: ["#b7f0c8", "#9ef0d8", "#d8f5b0", "#a6e8c0", "#c8f0d8"] },
  { id: "sand-light", name: "Sand Light", mode: "light", colors: ["#d8b48a", "#e8c8a0", "#c8d8b0", "#e0b8a0", "#f0d8b8"] },
  { id: "porcelain", name: "Porcelain", mode: "light", colors: ["#d8e0f0", "#f0d8e8", "#d8f0e8", "#e8e0f0", "#f0e8d8"] },
  { id: "slate", name: "Slate", mode: "light", colors: ["#c8d0dc", "#d8dce4", "#b8c4d4", "#e0e4ea", "#a8b4c4"] },
  { id: "minimal", name: "Minimal", mode: "light", colors: ["#ffffff", "#f7f5ef", "#111111", "#f7f5ef", "#111111"] },
];

const CUSTOM_KEY = "ptype.customThemes";

function validColor(c: unknown): c is string {
  return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
}

export function loadCustomThemes(): Theme[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((t): Theme | null => {
        if (!t || typeof t !== "object") return null;
        const o = t as Record<string, unknown>;
        if (typeof o.id !== "string" || typeof o.name !== "string") return null;
        if (o.mode !== "dark" && o.mode !== "light") return null;
        if (!Array.isArray(o.colors) || o.colors.length !== 5 || !o.colors.every(validColor)) return null;
        return {
          id: o.id,
          name: o.name,
          mode: o.mode,
          colors: o.colors as string[],
          ember: validColor(o.ember) ? o.ember : (o.colors as string[])[0],
          custom: true,
        };
      })
      .filter((t): t is Theme => !!t);
  } catch {
    return [];
  }
}

export function saveCustomThemes(themes: Theme[]): void {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(themes));
  } catch {
    /* full / blocked storage */
  }
}

export function allThemes(): Theme[] {
  return [...BUILTIN_THEMES, ...loadCustomThemes()];
}

export function themeById(id: string): Theme | undefined {
  return allThemes().find((t) => t.id === id);
}

export function slug(s: string): string {
  return (
    (s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28) || "theme"
  );
}
