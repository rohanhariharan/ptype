/**
 * The element surface: the few shapes a model may draw for the person.
 *
 * The model writes JSON, so nothing here trusts it. Every value is read
 * leniently, clamped, and dropped when it is not one of the four kinds —
 * a malformed element draws nothing rather than a crash in the app.
 */
import type { ElementNode, ElementTone } from '../os';

const MAX_NODES = 240;
const MAX_DEPTH = 6;
const MAX_TEXT = 2000;
const MAX_TITLE = 120;
const MAX_CHILDREN = 60;
const TONES: ElementTone[] = ['default', 'accent', 'ok', 'warn', 'err'];

/** Aliases a model reaches for. Everything lands on one of the five kinds. */
const ALIASES: Record<string, ElementNode['type']> = {
  stack: 'stack',
  column: 'stack',
  row: 'stack',
  vstack: 'stack',
  hstack: 'stack',
  group: 'stack',
  list: 'stack',
  panel: 'panel',
  card: 'panel',
  box: 'panel',
  frame: 'panel',
  section: 'panel',
  progress: 'progress',
  progressbar: 'progress',
  bar: 'progress',
  meter: 'progress',
  gauge: 'progress',
  text: 'text',
  label: 'text',
  p: 'text',
  paragraph: 'text',
  heading: 'text',
  divider: 'divider',
  rule: 'divider',
  hr: 'divider',
  separator: 'divider',
};

interface Budget {
  left: number;
}

function str(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function num(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function tone(value: unknown): ElementTone | undefined {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (TONES as string[]).includes(raw) ? (raw as ElementTone) : undefined;
}

/** The word the model used, normalised. Direction defaults need it: a "row"
 *  aliases to a stack, and a row stacks sideways. */
function rawKind(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
}

function node(input: unknown, depth: number, budget: Budget): ElementNode | null {
  if (depth > MAX_DEPTH || budget.left <= 0) return null;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const named = rawKind(raw.type ?? raw.kind ?? raw.element);
  // An untyped node holding children is a column: every XML-ish dialect that
  // nests items writes one, and dropping it would drop everything inside.
  const type = ALIASES[named] ?? (raw.children || raw.items || raw.nodes ? 'stack' : undefined);
  if (!type) return null;
  budget.left -= 1;

  switch (type) {
    case 'stack': {
      const children = childNodes(raw.children ?? raw.items ?? raw.nodes, depth, budget);
      if (!children.length) return null;
      const direction = String(raw.direction ?? raw.axis ?? '').toLowerCase();
      const sideways =
        direction === 'horizontal' ||
        direction === 'row' ||
        direction === 'h' ||
        named === 'row' ||
        named === 'hstack';
      const gap = num(raw.gap);
      return {
        type: 'stack',
        direction: sideways ? 'horizontal' : 'vertical',
        gap: gap === undefined ? undefined : Math.max(0, Math.min(48, Math.round(gap))),
        children,
      };
    }
    case 'panel': {
      const title = str(raw.title ?? raw.heading ?? raw.name, MAX_TITLE);
      const subtitle = str(raw.subtitle ?? raw.note ?? raw.caption, MAX_TITLE);
      const body = str(raw.body ?? raw.text ?? raw.content ?? raw.markdown, MAX_TEXT);
      const children = childNodes(raw.children ?? raw.items ?? raw.nodes, depth, budget);
      if (!title && !subtitle && !body && !children.length) return null;
      return { type: 'panel', title, subtitle, body, tone: tone(raw.tone), children: children.length ? children : undefined };
    }
    case 'progress': {
      const value = num(raw.value ?? raw.current ?? raw.now);
      if (value === undefined) return null;
      const max = num(raw.max ?? raw.total ?? raw.of);
      const top = max && max > 0 ? max : 100;
      return {
        type: 'progress',
        label: str(raw.label ?? raw.title, MAX_TITLE),
        value: Math.max(0, Math.min(top, value)),
        max: top,
        note: str(raw.note ?? raw.detail ?? raw.caption, MAX_TITLE),
        tone: tone(raw.tone),
      };
    }
    case 'text': {
      const text = str(raw.text ?? raw.value ?? raw.content, MAX_TEXT);
      if (!text) return null;
      const size = String(raw.size ?? '').toLowerCase();
      return {
        type: 'text',
        text,
        tone: tone(raw.tone),
        size: size === 'sm' || size === 'small' || size === 'lg' || size === 'large' ? (size.startsWith('s') ? 'sm' : 'lg') : undefined,
      };
    }
    case 'divider':
      return { type: 'divider' };
    default:
      return null;
  }
}

function childNodes(input: unknown, depth: number, budget: Budget): ElementNode[] {
  const list = Array.isArray(input) ? input : input === undefined || input === null ? [] : [input];
  const out: ElementNode[] = [];
  for (const item of list.slice(0, MAX_CHILDREN)) {
    if (budget.left <= 0) break;
    const child = node(item, depth + 1, budget);
    if (child) out.push(child);
  }
  return out;
}

/** Read whatever the model sent — an array, one node, or a JSON string of
 *  either — into the element list the surface draws. Empty when nothing in it
 *  is drawable. */
export function normalizeElements(input: unknown): ElementNode[] {
  let value = input;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return [];
    try {
      value = JSON.parse(text);
    } catch {
      return [];
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const box = value as Record<string, unknown>;
    // Tolerate {elements:[...]}, {root:{...}} and a bare node.
    const wrapped = box.elements ?? box.nodes ?? box.items ?? box.root ?? box.children;
    if (wrapped !== undefined && box.type === undefined && box.kind === undefined) {
      value = wrapped;
    } else {
      value = [value];
    }
  }
  if (!Array.isArray(value)) return [];
  const budget: Budget = { left: MAX_NODES };
  const out: ElementNode[] = [];
  for (const item of value.slice(0, MAX_CHILDREN)) {
    if (budget.left <= 0) break;
    const child = node(item, 0, budget);
    if (child) out.push(child);
  }
  return out;
}

/** One line for the work log, so the console says what was drawn. */
export function describeElements(nodes: ElementNode[]): string {
  const count = (list: ElementNode[]): number =>
    list.reduce((n, item) => n + 1 + ('children' in item && item.children ? count(item.children) : 0), 0);
  const total = count(nodes);
  const kinds = [...new Set(nodes.map((n) => n.type))];
  return `drew ${total} element${total === 1 ? '' : 's'}${kinds.length ? ` (${kinds.join(', ')})` : ''}`;
}
