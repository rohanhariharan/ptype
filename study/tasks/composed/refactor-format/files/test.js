import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderRow } from './app.js';
import { formatMoney } from './util.js';

test('formatMoney formats thousands and cents', () => {
  assert.equal(formatMoney(1234.5), '$1,234.50');
  assert.equal(formatMoney(0), '$0.00');
  assert.equal(formatMoney(-3), '-$3.00');
});

test('renderRow formats money through util.formatMoney', () => {
  assert.equal(renderRow({ first: 'Ada', last: 'Lovelace', amount: 1234.5 }), 'Ada Lovelace: $1,234.50');
  assert.equal(renderRow({ amount: 0 }), 'Anonymous: $0.00');
  assert.equal(renderRow({ first: '  Grace ', last: 'Hopper', amount: -3 }), 'Grace Hopper: -$3.00');
});
