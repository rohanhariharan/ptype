import { test, expect } from '@playwright/test';

const BASE = 'http://localhost:8787/api/device/dev-demo';

test('serves projects for a device key', async ({ request }) => {
  const res = await request.get(`${BASE}/projects`);
  expect(res.status()).toBe(200);
  const projects = await res.json();
  expect(projects.map((p: { id: string }) => p.id)).toEqual(['proj-album', 'proj-landing']);
  expect(projects[0].todos.length).toBeGreaterThan(0);
});

test('files a seed over POST and lists it back', async ({ request }) => {
  const res = await request.post(`${BASE}/query`, {
    data: { kind: 'voice', content: 'a seed from the api test', project_id: 'proj-album' },
  });
  expect(res.status()).toBe(201);
  const seed = await res.json();
  expect(seed.id).toBeTruthy();
  expect(seed.kind).toBe('voice');
  expect(seed.project_id).toBe('proj-album');

  const list = await request.get(`${BASE}/seeds`);
  const seeds = await list.json();
  expect(seeds.some((s: { id: string }) => s.id === seed.id)).toBe(true);
});

test('reports device info and 404s unknown routes', async ({ request }) => {
  const info = await request.get(`${BASE}`);
  expect(info.status()).toBe(200);
  expect((await info.json()).key).toBe('dev-demo');

  const missing = await request.get('http://localhost:8787/api/nope');
  expect(missing.status()).toBe(404);
});
