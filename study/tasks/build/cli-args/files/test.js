import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from './args.js';

test('parses --name value', () => {
  assert.deepEqual(parseArgs(['--name', 'Ada']), { name: 'Ada' });
});

test('parses --name=value', () => {
  assert.deepEqual(parseArgs(['--name=Ada']), { name: 'Ada' });
});

test('treats a lone flag as true and keeps other values', () => {
  assert.deepEqual(parseArgs(['--verbose', '--port=8080']), { verbose: true, port: '8080' });
});

test('ignores bare words', () => {
  assert.deepEqual(parseArgs(['build', '--name', 'Ada']), { name: 'Ada' });
});
