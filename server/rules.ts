import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Repo-native instructions. Every agent already reads AGENTS.md; ptype reads
 * the common variants too, so a repository's own conventions travel with the
 * work instead of being rediscovered (or contradicted) each session.
 */
const RULE_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.cursorrules',
  '.github/copilot-instructions.md',
  '.typecode/rules.md',
];

const PER_FILE = 4_000;
const TOTAL = 8_000;

function readIfFile(path: string): string {
  try {
    if (!existsSync(path) || !statSync(path).isFile()) return '';
    const text = readFileSync(path, 'utf8').trim();
    if (!text) return '';
    return text.length > PER_FILE ? `${text.slice(0, PER_FILE)}\n\n(truncated)` : text;
  } catch {
    return '';
  }
}

/** A prompt block for a project directory, or an empty string when it has none. */
export function projectRules(dir: string): string {
  if (!dir || !existsSync(dir)) return '';
  const parts: string[] = [];
  let used = 0;
  for (const name of RULE_FILES) {
    if (used >= TOTAL) break;
    const body = readIfFile(join(dir, name));
    if (!body) continue;
    const room = TOTAL - used;
    const clipped = body.length > room ? `${body.slice(0, room)}\n\n(truncated)` : body;
    parts.push(`### ${name}\n${clipped}`);
    used += clipped.length;
  }
  if (!parts.length) return '';
  return `\n\nProject rules from this repository. Follow them; they take precedence over generic style advice.\n\n${parts.join('\n\n')}`;
}

/** The rules filenames that exist, for a small UI/status line. */
export function rulesFiles(dir: string): string[] {
  if (!dir || !existsSync(dir)) return [];
  return RULE_FILES.filter((name) => {
    try {
      return existsSync(join(dir, name)) && statSync(join(dir, name)).isFile();
    } catch {
      return false;
    }
  });
}
