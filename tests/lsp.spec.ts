import { test, expect } from '@playwright/test';

const LSP = 'http://localhost:8787/api/lsp';

test('lists language servers with install status', async ({ request }) => {
  const res = await request.get(LSP);
  expect(res.status()).toBe(200);
  const { servers } = (await res.json()) as {
    servers: Array<{ command: string; installed: boolean; extensions: string[] }>;
  };
  expect(Array.isArray(servers)).toBe(true);
  expect(servers.length).toBeGreaterThan(0);
  for (const s of servers) {
    expect(typeof s.command).toBe('string');
    expect(typeof s.installed).toBe('boolean');
    expect(Array.isArray(s.extensions)).toBe(true);
  }
});

test('diagnostics requires a path', async ({ request }) => {
  const res = await request.post(LSP, { data: {} });
  expect(res.status()).toBe(400);
});

test('reports no server for an unknown file type', async ({ request }) => {
  const res = await request.post(LSP, { data: { op: 'diagnostics', path: 'notes.txt' } });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { ok: boolean; result: string };
  expect(body.ok).toBe(false);
  expect(body.result).toContain('no language server');
});
