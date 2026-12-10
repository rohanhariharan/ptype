/**
 * The person's Mac, as a read-only surface.
 *
 * The Electron shell runs a loopback service (AppleScript + Spotlight) and
 * hands the engine its URL and token at spawn. This is the client side: no MCP,
 * no connector, just another tool the model can call. If the engine was started
 * on its own — a terminal `ptype`, the Tauri app — there is no service and the
 * call says so plainly instead of failing silently.
 */
export type ComputerResult = { ok: boolean; output?: string; error?: string };

export const COMPUTER_ACTIONS = [
  'apps',
  'windows',
  'notes',
  'reminders',
  'calendar',
  'mail',
  'browser',
  'files',
] as const;

export type ComputerAction = (typeof COMPUTER_ACTIONS)[number];

export function computerAvailable(): boolean {
  return Boolean(process.env.PTYPE_COMPUTER_URL && process.env.PTYPE_COMPUTER_TOKEN);
}

export async function computer(action: string, query?: string): Promise<ComputerResult> {
  const base = process.env.PTYPE_COMPUTER_URL;
  const token = process.env.PTYPE_COMPUTER_TOKEN;
  if (!base || !token) {
    return {
      ok: false,
      error:
        'computer access is not running. It is a service the proto Engine desktop app starts with the engine; a standalone engine has no Mac to look at.',
    };
  }
  const name = String(action || '').trim().toLowerCase();
  if (!(COMPUTER_ACTIONS as readonly string[]).includes(name)) {
    return { ok: false, error: `unknown action "${name}" — one of ${COMPUTER_ACTIONS.join(', ')}` };
  }
  const url = `${base}/ask?action=${encodeURIComponent(name)}&query=${encodeURIComponent(query ?? '')}`;
  try {
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25_000) });
    const body = (await res.json()) as ComputerResult;
    if (!res.ok) return { ok: false, error: `computer service ${res.status}` };
    return body;
  } catch (err) {
    return { ok: false, error: `could not reach the computer service: ${(err as Error).message}` };
  }
}
