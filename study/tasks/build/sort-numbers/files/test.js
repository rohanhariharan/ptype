import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ascending, descending } from './numbers.js';

test('ascending sorts numerically', () => {
  assert.deepEqual(ascending([10, 9, 100, 1]), [1, 9, 10, 100]);
});

test('descending is the reverse', () => {
  assert.deepEqual(descending([10, 9, 100, 1]), [100, 10, 9, 1]);
});

test('neither function mutates its input', () => {
  const input = [3, 1, 2];
  ascending(input);
  descending(input);
  assert.deepEqual(input, [3, 1, 2]);
});
