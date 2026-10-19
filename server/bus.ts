import { EventEmitter } from 'node:events';

/** A tiny in-process change bus. Store writers ping it; the SSE endpoint forwards
 *  the pings so surfaces can live-refresh instead of polling. */
export const bus = new EventEmitter();
bus.setMaxListeners(0);

export type ChangeKind = 'ledger' | 'job';
export function notify(kind: ChangeKind = 'ledger') {
  bus.emit('change', kind);
}
