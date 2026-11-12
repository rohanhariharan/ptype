import { totalmem } from 'node:os';

/** A curated model catalogue, grouped by brand rather than by endpoint.
 *  The point is to let a person choose "DeepSeek, deep" without knowing that
 *  it lives behind an OpenAI-compatible URL. */
export type ModelMode = 'local' | 'cloud';
export type ModelTier = 'fast' | 'balanced' | 'deep';

export interface CatalogBrand {
  id: string;
  name: string;
  kind: 'ollama' | 'openai' | 'anthropic';
  /** Empty for Ollama, which always runs on the loopback. */
  url: string;
}

export interface CatalogModel {
  id: string;
  name: string;
  brand: string;
  mode: ModelMode;
  /** fast = low thinking and quick; deep = high thinking and slow. */
  tier: ModelTier;
  /** Rough resident size, for the "will this fit" check. Local only. */
  sizeGb?: number;
  note: string;
}

export const BRANDS: CatalogBrand[] = [
  { id: 'meta', name: 'Llama', kind: 'ollama', url: '' },
  { id: 'qwen', name: 'Qwen', kind: 'ollama', url: '' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'ollama', url: '' },
  { id: 'google', name: 'Gemma', kind: 'ollama', url: '' },
  { id: 'mistral', name: 'Mistral', kind: 'ollama', url: '' },
  { id: 'microsoft', name: 'Phi', kind: 'ollama', url: '' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', url: 'https://api.openai.com' },
  { id: 'anthropic', name: 'Claude', kind: 'anthropic', url: 'https://api.anthropic.com' },
  { id: 'deepseek-cloud', name: 'DeepSeek', kind: 'openai', url: 'https://api.deepseek.com' },
  { id: 'google-cloud', name: 'Gemini', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { id: 'mistral-cloud', name: 'Mistral', kind: 'openai', url: 'https://api.mistral.ai' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', url: 'https://openrouter.ai/api' },
];

export const MODELS: CatalogModel[] = [
  // ---- local (Ollama) ----
  { id: 'llama3.2:3b', name: 'Llama 3.2 3B', brand: 'meta', mode: 'local', tier: 'fast', sizeGb: 2.5, note: 'Quick answers, small footprint.' },
  { id: 'llama3.1:8b', name: 'Llama 3.1 8B', brand: 'meta', mode: 'local', tier: 'balanced', sizeGb: 5.5, note: 'The dependable generalist.' },
  { id: 'llama3.3:70b', name: 'Llama 3.3 70B', brand: 'meta', mode: 'local', tier: 'deep', sizeGb: 43, note: 'Close to hosted quality, needs the RAM.' },

  { id: 'qwen3:4b', name: 'Qwen3 4B', brand: 'qwen', mode: 'local', tier: 'fast', sizeGb: 3, note: 'Fast and surprisingly capable.' },
  { id: 'qwen3:8b', name: 'Qwen3 8B', brand: 'qwen', mode: 'local', tier: 'balanced', sizeGb: 5.5, note: 'Strong all-rounder, good at code.' },
  { id: 'qwen3:32b', name: 'Qwen3 32B', brand: 'qwen', mode: 'local', tier: 'deep', sizeGb: 20, note: 'Careful work when the machine can carry it.' },

  { id: 'deepseek-r1:1.5b', name: 'DeepSeek R1 1.5B', brand: 'deepseek', mode: 'local', tier: 'fast', sizeGb: 1.5, note: 'Reasoning traces at the smallest size.' },
  { id: 'deepseek-r1:8b', name: 'DeepSeek R1 8B', brand: 'deepseek', mode: 'local', tier: 'balanced', sizeGb: 5.5, note: 'Shows its working, still fits a laptop.' },
  { id: 'deepseek-r1:32b', name: 'DeepSeek R1 32B', brand: 'deepseek', mode: 'local', tier: 'deep', sizeGb: 20, note: 'The deepest local reasoning here.' },

  { id: 'gemma3:4b', name: 'Gemma 3 4B', brand: 'google', mode: 'local', tier: 'fast', sizeGb: 3.5, note: 'Light, tidy, good at prose.' },
  { id: 'gemma3:12b', name: 'Gemma 3 12B', brand: 'google', mode: 'local', tier: 'balanced', sizeGb: 8.5, note: 'A comfortable middle.' },
  { id: 'gemma3:27b', name: 'Gemma 3 27B', brand: 'google', mode: 'local', tier: 'deep', sizeGb: 17, note: 'Careful, slower, local.' },

  { id: 'mistral:7b', name: 'Mistral 7B', brand: 'mistral', mode: 'local', tier: 'balanced', sizeGb: 4.5, note: 'Plain, reliable, well-tested.' },
  { id: 'mixtral:8x7b', name: 'Mixtral 8×7B', brand: 'mistral', mode: 'local', tier: 'deep', sizeGb: 26, note: 'Mixture of experts, heavy on RAM.' },

  { id: 'phi4-mini', name: 'Phi 4 Mini', brand: 'microsoft', mode: 'local', tier: 'fast', sizeGb: 2.5, note: 'Small model tuned for reasoning.' },
  { id: 'phi4:14b', name: 'Phi 4 14B', brand: 'microsoft', mode: 'local', tier: 'balanced', sizeGb: 9, note: 'More headroom than its size suggests.' },

  // ---- cloud ----
  { id: 'gpt-4.1-mini', name: 'GPT-4.1 mini', brand: 'openai', mode: 'cloud', tier: 'fast', note: 'Cheap and quick.' },
  { id: 'gpt-4.1', name: 'GPT-4.1', brand: 'openai', mode: 'cloud', tier: 'balanced', note: 'The default hosted choice.' },
  { id: 'o4-mini', name: 'o4-mini', brand: 'openai', mode: 'cloud', tier: 'deep', note: 'Reasons before it answers.' },
  { id: 'o3', name: 'o3', brand: 'openai', mode: 'cloud', tier: 'deep', note: 'The most thinking, the most waiting.' },

  { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', brand: 'anthropic', mode: 'cloud', tier: 'fast', note: 'Fast and cheap.' },
  { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5', brand: 'anthropic', mode: 'cloud', tier: 'balanced', note: 'The steady middle.' },
  { id: 'claude-opus-4-1', name: 'Claude Opus 4.1', brand: 'anthropic', mode: 'cloud', tier: 'deep', note: 'Long, careful work.' },

  { id: 'deepseek-chat', name: 'DeepSeek Chat', brand: 'deepseek-cloud', mode: 'cloud', tier: 'fast', note: 'Cheap general chat.' },
  { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', brand: 'deepseek-cloud', mode: 'cloud', tier: 'deep', note: 'Thinks in the open before answering.' },

  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', brand: 'google-cloud', mode: 'cloud', tier: 'fast', note: 'Quick, long context.' },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', brand: 'google-cloud', mode: 'cloud', tier: 'deep', note: 'Long context and careful.' },

  { id: 'mistral-small-latest', name: 'Mistral Small', brand: 'mistral-cloud', mode: 'cloud', tier: 'fast', note: 'Quick and inexpensive.' },
  { id: 'mistral-large-latest', name: 'Mistral Large', brand: 'mistral-cloud', mode: 'cloud', tier: 'balanced', note: 'Their strongest general model.' },

  { id: 'openrouter/free', name: 'Free router', brand: 'openrouter', mode: 'cloud', tier: 'fast', note: 'One free key, picks a live free model.' },
];

/** Total memory on this machine, so the picker can grey out what will not fit.
 *  A model needs headroom beyond its weights for the context and the OS. */
export function systemRamGb(): number {
  return Math.round((totalmem() / 1024 ** 3) * 10) / 10;
}

export function fitsOnMachine(model: CatalogModel, ramGb = systemRamGb()): boolean {
  if (model.mode !== 'local' || !model.sizeGb) return true;
  return model.sizeGb <= ramGb * 0.7;
}

export function brandOf(id: string): CatalogBrand | undefined {
  return BRANDS.find((b) => b.id === id);
}
