import { randomUUID } from 'node:crypto';

/** A set of questions waiting for the surface to answer. The stream stays open
 *  while the model waits; answering resolves the tool call and the loop runs on. */
export interface AskQuestion {
  id: string;
  question: string;
  options: string[];
}

interface Pending {
  resolve: (answers: Record<string, string>) => void;
}

const pending = new Map<string, Pending>();

export function openQuestion(signal?: AbortSignal): { id: string; answers: Promise<Record<string, string>> } {
  const id = randomUUID();
  const answers = new Promise<Record<string, string>>((resolve, reject) => {
    const onAbort = () => {
      pending.delete(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    pending.set(id, {
      resolve: (value) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      },
    });
  });
  return { id, answers };
}

/** Resolve a waiting set. Returns false if the turn was stopped or answered. */
export function answerQuestion(id: string, answers: Record<string, string>): boolean {
  const waiting = pending.get(id);
  if (!waiting) return false;
  pending.delete(id);
  waiting.resolve(answers);
  return true;
}
