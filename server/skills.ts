import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Skills are reusable working instructions. Two are built in (frontend and
 * backend); people can add their own as markdown files. A skill is loaded on
 * demand by the agent, or auto-loaded when the task clearly calls for it.
 *
 *   ~/.config/ptype/skills/<id>.md      (override with PTYPE_SKILLS_DIR)
 *
 *   ---
 *   name: My skill
 *   description: What it is for
 *   triggers: word, phrase, another
 *   ---
 *   Markdown instructions.
 */
export interface Skill {
  id: string;
  name: string;
  description: string;
  triggers: string[];
  body: string;
  builtin?: boolean;
  updatedAt?: number;
}

const FRONTEND_BODY = `# Frontend skill

Build a real interface, not a wireframe. Start with content and hierarchy, then make the surface.

## Hierarchy and type
- Write the actual copy first. If the brief has no copy, write plausible, specific copy — never lorem ipsum.
- Use one display face and one text face, or one well-chosen family with a clear scale. Avoid more than two families.
- Set a deliberate scale (for example 12 / 14 / 16 / 20 / 28 / 40 / 64 / 96) and stick to it.
- Use a spacing scale (4 or 8px). Group related things tightly; separate sections generously.
- Limit the palette to a paper, an ink, one accent, and at most two supporting colors.

## Layout
- Design at 390px, 768px and 1440px. Check every one.
- No horizontal scrolling. No fixed-width blocks that break on mobile.
- Decorative art sits behind copy: z-index, pointer-events: none, and a safe margin. It must never cover text at 390px.
- A fixed header needs a scrolled background or a contrast-safe treatment. If you style a .scrolled state, wire the scroll listener. Never let black text sit on a black section.
- Touch targets are at least 44px. Keep body copy between 45 and 75 characters per line.

## Motion
- Motion supports hierarchy; it does not hide content.
- Any opacity:0 / reveal class must have a visible state and a reduced-motion and no-JS fallback. Prefer one Reveal component over hand-wiring refs and missing some elements.
- Scrollytelling means a scroll-driven narrative: sticky or pinned scenes, progress and scene changes. Fade-up-on-scroll alone is not scrollytelling.
- Respect prefers-reduced-motion.

## Content and art
- No giant initials, empty boxes, lorem ipsum or generic gradient blobs as project art. Use real assets, CSS compositions, typography or abstract geometry that supports the story.
- Use the current year for copyrights and dates.
- Write links as real links (mailto, https, anchors), not buttons that pretend to be links.

## Accessibility
- Semantic landmarks (header, nav, main, section, footer) and one h1 per page.
- Visible focus states. Labels for every input. Alt text for meaningful images.
- aria-controls must point at an element that exists.
- Do not rely on color alone to carry meaning.

## Consistency and performance
- Keep the class vocabulary in sync. Every className in the markup must have a matching CSS rule, and every CSS hook (hero-orbit, chapter-art, section, story-track) must exist in the DOM. Renaming one side only produces a broken page.
- Do not apply backdrop-filter to long body paragraphs. Use glass on functional surfaces — nav, cards, floating notes, actions — not every section. Large blurred areas are slow and make copy look boxed.
- Load only the font weights the CSS actually uses. A stylesheet that uses weight 400 should not request 400, 500 and 600 for every family. Put the font stylesheet in index.html with preconnect instead of an @import inside CSS.
- Style every anchor in the chrome: navigation and card links must set color and text-decoration, or they render as default blue underlined links inside a designed pill or card.
- Size decorative art in relative units. A 340px circle that looks right at 1440px swallows the artwork at 390px; scale it with vw and keep the monogram clear of it.
- Keep section padding classes. Removing a rhythm/padding class while keeping the CSS is how headings end up under a fixed header.
- Check that decorative art is actually in the markup and visible at 390px and 1440px. Do not leave orphaned classes or unused visual hooks.
- After changing markup, re-check the CSS selectors and the computed layout. Call check_ui at 390 and 1440; fix console errors, horizontal overflow, broken images and classes with no CSS rule before debriefing.

## Visual QA
Before finishing, audit:
- opacity:0 without a visible class on section intros, contact copy and body text
- a .scrolled header style with no scroll listener
- decorative art over copy at 390px
- horizontal overflow and clipped text
- placeholder initials / empty art
- broken aria-controls, missing alt text and the current year`;

const BACKEND_BODY = `# Backend skill

Build the contract, the data and the failure paths — not just the happy path.

## Contract first
- Define the resources, methods, status codes, error shape and auth before writing handlers.
- Return consistent errors: { error: string, code?: string, details?: unknown }.
- Validate every input at the boundary. Never trust the client, query strings or headers.

## Data
- Model keys, uniqueness, nullability, constraints and indexes deliberately.
- Use transactions for multi-step writes.
- Write migrations both ways (up and down) and keep them deterministic.
- Avoid N+1 queries. Paginate lists. Add indexes for the filters and joins you actually use.
- Cache only with a clear invalidation rule.

## Auth and safety
- Authenticate, then authorize every resource. Use least privilege.
- Keep secrets in environment variables, never in source or logs.
- Rate-limit public endpoints. Configure CORS and CSRF deliberately.
- Do not return stack traces or internal paths to clients.

## Errors and observability
- Use typed errors and map them to status codes at the edge.
- Structured logs with a request id. Log failures, not secrets or full payloads.
- Add a health endpoint and graceful shutdown.

## Tests
- Unit tests for rules, integration tests for routes and the database.
- Cover success, validation failure, auth failure, not-found and conflict.
- Use a throwaway test database; never point tests at production.
- Run the project's own test, build and lint commands before finishing.

## Performance and ops
- Measure before optimizing. Watch indexes, payload size, timeouts and retries.
- Make background jobs idempotent. Include retry and dead-letter behavior.
- Document required env vars and the migration/deploy order.
- Provide a rollback path for schema changes.`;

export const BUILTIN_SKILLS: Skill[] = [
  {
    id: 'frontend',
    name: 'Frontend',
    description: 'Responsive interfaces, visual hierarchy, motion, accessibility and page-level polish.',
    triggers: [
      'frontend', 'ui', 'ux', 'web', 'website', 'page', 'site', 'css', 'html',
      'react', 'next', 'vite', 'tailwind', 'component', 'layout', 'responsive',
      'animation', 'motion', 'scrollytelling', 'design', 'interface', 'landing',
    ],
    body: FRONTEND_BODY,
    builtin: true,
  },
  {
    id: 'backend',
    name: 'Backend',
    description: 'APIs, data models, auth, validation, migrations, tests and operational safety.',
    triggers: [
      'backend', 'api', 'server', 'endpoint', 'rest', 'graphql', 'database', 'db',
      'sql', 'sqlite', 'postgres', 'mysql', 'auth', 'authentication', 'authorization',
      'migration', 'schema', 'queue', 'worker', 'service', 'express', 'fastify',
      'nest', 'django', 'flask', 'rails', 'golang', 'cargo', 'rust',
    ],
    body: BACKEND_BODY,
    builtin: true,
  },
];

function skillsDir(): string {
  return process.env.PTYPE_SKILLS_DIR ?? join(homedir(), '.config', 'ptype', 'skills');
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) || 'skill';
}

function parse(id: string, raw: string): Skill | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(raw);
  if (!match) return null;
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index < 0) continue;
    meta[line.slice(0, index).trim().toLowerCase()] = line.slice(index + 1).trim();
  }
  const name = meta.name || id;
  return {
    id,
    name,
    description: meta.description || '',
    triggers: (meta.triggers || '').split(',').map((t) => t.trim()).filter(Boolean),
    body: match[2].trim(),
    updatedAt: undefined,
  };
}

function readUserSkills(): Skill[] {
  let names: string[] = [];
  try {
    names = readdirSync(skillsDir()).filter((name) => name.endsWith('.md'));
  } catch {
    return [];
  }
  const out: Skill[] = [];
  for (const name of names) {
    const path = join(skillsDir(), name);
    try {
      if (!statSync(path).isFile()) continue;
      const skill = parse(name.slice(0, -3), readFileSync(path, 'utf8'));
      if (skill) {
        try {
          skill.updatedAt = statSync(path).mtimeMs;
        } catch {
          /* ignore */
        }
        out.push(skill);
      }
    } catch {
      /* skip unreadable file */
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function listSkills(): Skill[] {
  return [...BUILTIN_SKILLS, ...readUserSkills()];
}

export function getSkill(id: string): Skill | undefined {
  const clean = (id || '').trim().toLowerCase();
  return listSkills().find((skill) => skill.id.toLowerCase() === clean);
}

export interface SkillInput {
  name?: string;
  description?: string;
  triggers?: string[] | string;
  body?: string;
}

function normalizeTriggers(value: SkillInput['triggers']): string[] {
  if (Array.isArray(value)) return value.map((t) => String(t).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((t) => t.trim()).filter(Boolean);
  return [];
}

export function saveSkill(input: SkillInput, id?: string): Skill {
  const name = String(input.name ?? '').trim();
  const body = String(input.body ?? '').trim();
  if (!name) throw new Error('name is required');
  if (!body) throw new Error('instructions are required');
  const cleanId = (id?.trim() || slug(name)).toLowerCase();
  if (BUILTIN_SKILLS.some((skill) => skill.id === cleanId)) {
    throw new Error('built-in skills are read-only — duplicate it as a custom skill');
  }
  const file = join(skillsDir(), `${cleanId}.md`);
  if (!id && existsSync(file)) throw new Error('a skill with that name already exists');
  mkdirSync(skillsDir(), { recursive: true });
  const triggers = normalizeTriggers(input.triggers);
  const text = [
    '---',
    `name: ${name}`,
    `description: ${String(input.description ?? '').trim()}`,
    `triggers: ${triggers.join(', ')}`,
    '---',
    body,
    '',
  ].join('\n');
  writeFileSync(file, text, 'utf8');
  return getSkill(cleanId) as Skill;
}

export function deleteSkill(id: string): boolean {
  const clean = (id || '').trim().toLowerCase();
  if (BUILTIN_SKILLS.some((skill) => skill.id === clean)) throw new Error('built-in skills cannot be deleted');
  const file = join(skillsDir(), `${clean}.md`);
  if (!existsSync(file)) return false;
  rmSync(file, { force: true });
  return true;
}

/** Skills whose triggers appear in the task text, strongest first. */
export function matchSkills(text: string, limit = 2): Skill[] {
  const lower = ` ${text.toLowerCase()} `;
  const scored = listSkills()
    .map((skill) => {
      let score = 0;
      for (const trigger of skill.triggers) {
        const t = trigger.toLowerCase().trim();
        if (!t) continue;
        if (new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(lower)) {
          score += t.includes(' ') ? 3 : 1;
        }
      }
      if (lower.includes(skill.name.toLowerCase())) score += 2;
      return { skill, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit)).map((row) => row.skill);
}

export function availableSkillsBlock(limit = 12): string {
  const skills = listSkills().slice(0, limit);
  if (!skills.length) return '';
  return `Available skills:\n${skills.map((skill) => `- ${skill.id} — ${skill.name}: ${skill.description}`).join('\n')}`;
}

export function skillBlock(skill: Skill, maxChars = 6000): string {
  return `## Skill: ${skill.name}\n${skill.body.slice(0, maxChars)}`;
}
