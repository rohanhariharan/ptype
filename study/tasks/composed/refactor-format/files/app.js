import { formatMoney } from './util.js';

export function renderRow(user) {
  const first = String(user.first ?? '').trim();
  const last = String(user.last ?? '').trim();
  const name = [first, last].filter(Boolean).join(' ') || 'Anonymous';
  const amount = Number(user.amount ?? 0);
  const money = `$${amount.toFixed(2)}`;
  return `${name}: ${money}`;
}
