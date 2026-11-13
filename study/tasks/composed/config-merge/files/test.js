import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, merge } from './config.js';
import { load } from './load.js';

test('merge deep-merges one level', () => {
  assert.deepEqual(merge({ headers: { accept: 'json', lang: 'en' } }, { headers: { accept: 'xml' } }), {
    headers: { accept: 'xml', lang: 'en' },
  });
});

test('load applies env overrides and keeps other defaults', () => {
  assert.deepEqual(load({ RETRIES: '5', ACCEPT: 'xml' }), {
    retries: 5,
    timeout: 1000,
    headers: { accept: 'xml', lang: 'en' },
  });
});

test('load does not mutate defaults', () => {
  load({ RETRIES: '9', ACCEPT: 'xml' });
  assert.deepEqual(defaults, { retries: 3, timeout: 1000, headers: { accept: 'json', lang: 'en' } });
});
