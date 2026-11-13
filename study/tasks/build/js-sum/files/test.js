import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sum } from './math.js';

test('sum adds two numbers', () => {
  assert.equal(sum(2, 3), 5);
  assert.equal(sum(-4, 1), -3);
  assert.equal(sum(0.5, 0.25), 0.75);
});
