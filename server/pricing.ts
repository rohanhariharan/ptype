/** What a turn cost. Prices are list prices in USD per million tokens, kept
 *  here so the chat can show a real number instead of a guess. Local models
 *  cost nothing, and an unknown model shows tokens without money. */

export interface Usage {
  prompt: number;
  completion: number;
  /** Tokens the provider served from its prompt cache — cheaper or free. */
  cacheRead?: number;
  cacheWrite?: number;
}

interface Row {
  match: RegExp;
  input: number;
  output: number;
}

const TABLE: Row[] = [
  { match: /^gpt-4o-mini/, input: 0.15, output: 0.6 },
  { match: /^gpt-4o/, input: 2.5, output: 10 },
  { match: /^gpt-4\.1-mini/, input: 0.4, output: 1.6 },
  { match: /^gpt-4\.1/, input: 2, output: 8 },
  { match: /^gpt-4\.5/, input: 75, output: 150 },
  { match: /^o4-mini/, input: 1.1, output: 4.4 },
  { match: /^o3-mini/, input: 1.1, output: 4.4 },
  { match: /^o3/, input: 2, output: 8 },
  { match: /^o1/, input: 15, output: 60 },
  { match: /haiku/, input: 0.8, output: 4 },
  { match: /sonnet/, input: 3, output: 15 },
  { match: /opus/, input: 15, output: 75 },
  { match: /^gemini-2\.5-flash/, input: 0.3, output: 2.5 },
  { match: /^gemini-2\.5-pro/, input: 1.25, output: 10 },
  { match: /^deepseek/, input: 0.27, output: 1.1 },
];

export function costOf(model: string, usage: Usage, local = false): number | undefined {
  if (local) return 0;
  const name = (model || '').toLowerCase();
  const row = TABLE.find((entry) => entry.match.test(name));
  if (!row) return undefined;
  return (usage.prompt / 1_000_000) * row.input + (usage.completion / 1_000_000) * row.output;
}

/** $0.0042, or $0.00 for a local model. */
export function money(value: number): string {
  if (value <= 0) return 'free';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}
