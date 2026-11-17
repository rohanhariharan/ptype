/**
 * The one settings file. Everything a person might want to change by hand —
 * the model endpoint and key, the system prompt, the Google client — lives in
 * `~/.config/ptype/settings.json` as plain JSON, so the app can open it in the
 * editor and an agent can edit the same file without a UI in the way.
 *
 * The file is the source of truth: it is read when it changes (mtime), seeded
 * on first use, and written through whenever the app changes a value itself.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface SettingsFile {
  /** Where the engine listens, for the desktop app to find it again. */
  engine?: { base?: string };
  model?: { kind?: string; url?: string; model?: string; apiKey?: string };
  chat?: { systemPrompt?: string; startPlaceholder?: string };
  auth?: { google?: { clientId?: string; clientSecret?: string } };
  /** Appearance and start-screen preferences, owned by the desktop app. */
  app?: Record<string, unknown>;
}

export function settingsPath(): string {
  return process.env.PTYPE_SETTINGS?.trim() || join(homedir(), '.config', 'ptype', 'settings.json');
}

let cache: { at: number; value: SettingsFile } | null = null;

/** Read the file, reusing the last parse while it is unchanged. */
export function readSettings(): SettingsFile {
  const path = settingsPath();
  try {
    const stat = statSync(path);
    if (cache && cache.at === stat.mtimeMs) return cache.value;
    const value = JSON.parse(readFileSync(path, 'utf8')) as SettingsFile;
    cache = { at: stat.mtimeMs, value };
    return value;
  } catch {
    return cache?.value ?? {};
  }
}

/** True when the file exists and parses — the UI says which it is. */
export function settingsState(): { path: string; exists: boolean; ok: boolean } {
  const path = settingsPath();
  if (!existsSync(path)) return { path, exists: false, ok: false };
  try {
    JSON.parse(readFileSync(path, 'utf8'));
    return { path, exists: true, ok: true };
  } catch {
    return { path, exists: true, ok: false };
  }
}

export function writeSettings(next: SettingsFile): void {
  const path = settingsPath();
  try {
    mkdirSync(dirname(path), { recursive: true });
    const body = `${JSON.stringify(next, null, 2)}\n`;
    // Write beside the file and rename, so a crash mid-write cannot leave a
    // half-parsed settings file behind.
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, body, 'utf8');
    renameSync(tmp, path);
    // It can hold an API key: owner-only, always.
    chmodSync(path, 0o600);
    cache = { at: statSync(path).mtimeMs, value: next };
  } catch {
    /* a settings write must never break a turn */
  }
}

/** Change one part and keep the rest exactly as it was on disk. */
export function patchSettings(patch: SettingsFile): SettingsFile {
  const current = readSettings();
  const next: SettingsFile = {
    ...current,
    ...patch,
    engine: { ...current.engine, ...patch.engine },
    model: { ...current.model, ...patch.model },
    chat: { ...current.chat, ...patch.chat },
    auth: { ...current.auth, ...patch.auth },
    app: { ...current.app, ...patch.app },
  };
  writeSettings(next);
  return next;
}

/** Create the file with defaults the first time it is asked for. */
export function seedSettings(seed: SettingsFile): SettingsFile {
  if (existsSync(settingsPath())) return readSettings();
  writeSettings(seed);
  return readSettings();
}
