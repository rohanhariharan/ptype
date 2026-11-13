import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateUser, createUser } from './user.js';

test('accepts a valid user', () => {
  assert.deepEqual(validateUser({ name: 'Ada', email: 'ada@example.com', password: 'correct horse' }), { ok: true, errors: [] });
});

test('reports every problem, with a message each', () => {
  const result = validateUser({ name: ' ', email: 'nope', password: 'short' });
  assert.equal(result.ok, false);
  assert.equal(result.errors.length, 3);
  assert.match(result.errors.join(' '), /name/i);
  assert.match(result.errors.join(' '), /email/i);
  assert.match(result.errors.join(' '), /password/i);
});

test('createUser normalises and throws on invalid input', () => {
  assert.deepEqual(createUser({ name: ' Ada ', email: 'ADA@Example.com', password: 'correct horse' }), {
    id: 'ada@example.com',
    name: 'Ada',
  });
  assert.throws(() => createUser({ name: '', email: 'nope', password: 'x' }), /name/i);
});
