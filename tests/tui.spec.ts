import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

test('the shell companion streams one reply and exits', async () => {
  const { stdout } = await run('node', ['tui/companion.mjs', '--once', 'Name one colour, one word.'], {
    timeout: 60_000,
  });
  expect(stdout.trim().length).toBeGreaterThan(0);
});
