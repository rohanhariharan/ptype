import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = 'http://localhost:8787';
const WORKSPACE = process.env.PTYPE_HOME ?? join(homedir(), 'ptype');

function gitAvailable(): boolean {
  try {
    execSync('git --version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('the agent uses real tools, writes files, and passes the tester', async ({ request }) => {
  test.setTimeout(300_000);
  await request.post(`${API}/api/dev/reset`);

  const res = await request.post(`${API}/api/device/dev-demo/run`, {
    data: { todoId: 't5' },
    timeout: 240_000,
  });
  expect(res.status()).toBe(200);
  const { thread, snapshot } = await res.json();

  const t5 = snapshot.projects.find((p: { id: string }) => p.id === 'proj-album').todos.find((t: { id: string }) => t.id === 't5');
  expect(t5.state).toBe('done');
  expect(t5.tested_by).toBe('tester');

  const kinds = thread.actions.map((a: { kind: string }) => a.kind);
  expect(kinds).toContain('write');
  expect(kinds).toContain('test');

  // Real files landed in the project workspace on disk.
  const dir = join(WORKSPACE, 'musical-inspiration-for-the-album');
  expect(existsSync(dir)).toBe(true);
  const files = readdirSync(dir).filter((f) => f !== '.git');
  expect(files.length).toBeGreaterThan(0);

  if (gitAvailable()) {
    const album = snapshot.projects.find((p: { id: string }) => p.id === 'proj-album');
    expect(album.git).toMatch(/^[0-9a-f]{7,40}$/);
  }
});

test('an unknown task 404s', async ({ request }) => {
  const res = await request.post(`${API}/api/device/dev-demo/run`, { data: { todoId: 'nope' } });
  expect(res.status()).toBe(404);
});
