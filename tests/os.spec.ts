import { test, expect, type Page } from '@playwright/test';

const debug = (page: Page) => page.locator('#debug');

async function screen(page: Page) {
  return (await debug(page).getAttribute('data-screen')) ?? '';
}

async function waitForScreen(page: Page, name: string) {
  await expect.poll(() => screen(page), { timeout: 12_000 }).toBe(name);
}

async function pttBox(page: Page) {
  const box = await page.locator('#ptt').boundingBox();
  if (!box) throw new Error('no push-to-talk button');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function holdToTalk(page: Page) {
  const p = await pttBox(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
}

async function doublePress(page: Page) {
  const p = await pttBox(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.up();
}

async function tapRegion(page: Page, id: string) {
  await expect
    .poll(() => page.evaluate((i) => window.__regions.some((r) => r.id === i), id), { timeout: 12_000 })
    .toBe(true);
  const point = await page.evaluate((i) => {
    const g = window.__regions.find((r) => r.id === i)!;
    const c = document.getElementById('screen') as HTMLCanvasElement;
    const b = c.getBoundingClientRect();
    return {
      x: b.left + ((g.x + g.w / 2) / 480) * b.width,
      y: b.top + ((g.y + g.h / 2) / 480) * b.height,
    };
  }, id);
  await page.mouse.click(point.x, point.y);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/emulator/index.html');
});

test('boots through wifi to the home screen with project tiles', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  const ids = await page.evaluate(() => window.__regions.map((r) => r.id));
  expect(ids).toEqual(expect.arrayContaining(['customize', 'proj:0', 'proj:1']));
  await expect(debug(page)).toHaveAttribute('data-seeds', '0');
  await expect(debug(page)).toHaveAttribute('data-online', 'true');
});

test('tapping a tile opens that project', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'proj:1');
  await waitForScreen(page, 'project');
  await expect(debug(page)).toHaveAttribute('data-focused', '1');
});

test('double-pressing the button returns to the home screen', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'proj:0');
  await waitForScreen(page, 'project');

  await doublePress(page);
  await waitForScreen(page, 'homescreen');
  await expect(debug(page)).toHaveAttribute('data-seeds', '0');
});

test('a push-to-talk capture becomes a filed seed', async ({ page }) => {
  await waitForScreen(page, 'homescreen');

  await holdToTalk(page);
  await waitForScreen(page, 'listening');
  await expect(debug(page)).toHaveAttribute('data-mark', 'listening');

  await page.mouse.up();
  await waitForScreen(page, 'capture');
  await waitForScreen(page, 'working');

  await expect(debug(page)).toHaveAttribute('data-seeds', '1');
  await waitForScreen(page, 'homescreen');

  const seeds = await page.evaluate(() => window.__seeds);
  expect(seeds).toHaveLength(1);
  expect(seeds[0].kind).toBe('voice');
  expect(seeds[0].project_id).toBe('proj-album');
});

test('the dude can be named and customised', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'customize');
  await waitForScreen(page, 'customize');

  await tapRegion(page, 'swatch:ocean');
  await expect(debug(page)).toHaveAttribute('data-palette', 'ocean');

  await tapRegion(page, 'tab:eyes');
  await tapRegion(page, 'eyes:round');
  await expect(debug(page)).toHaveAttribute('data-eyes', 'round');

  await page.locator('#name').fill('Ember');
  await expect(debug(page)).toHaveAttribute('data-name', 'Ember');

  await doublePress(page);
  await waitForScreen(page, 'homescreen');
  const name = await page.evaluate(() => window.__appearance.name);
  expect(name).toBe('Ember');
});

test('a project is a board of task cards that open threads', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'proj:0');
  await waitForScreen(page, 'project');

  const board = await page.evaluate(() => window.__regions.map((r) => r.id));
  expect(board).toEqual(expect.arrayContaining(['task:t1', 'task:t2', 'continue']));

  await tapRegion(page, 'task:t1');
  await waitForScreen(page, 'thread');
  await expect(debug(page)).toHaveAttribute('data-thread', 't1');
  const thread = await page.evaluate(() => window.__regions.map((r) => r.id));
  expect(thread).toContain('continue');
});

test('the project board scrolls', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'proj:0');
  await waitForScreen(page, 'project');
  await expect(debug(page)).toHaveAttribute('data-scroll', '0');

  const box = await page.locator('#screen').boundingBox();
  if (!box) throw new Error('no screen');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 800);
  await expect.poll(async () => Number(await debug(page).getAttribute('data-scroll'))).toBeGreaterThan(0);
});

test('hovering an action icon shows its description', async ({ page }) => {
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'proj:0');
  await waitForScreen(page, 'project');

  const box = await page.locator('#screen').boundingBox();
  if (!box) throw new Error('no screen');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 1400);
  await expect
    .poll(() => page.evaluate(() => window.__regions.some((r) => r.id.startsWith('act:'))))
    .toBe(true);

  const point = await page.evaluate(() => {
    const g = window.__regions.find((r) => r.id.startsWith('act:'))!;
    const c = document.getElementById('screen') as HTMLCanvasElement;
    const b = c.getBoundingClientRect();
    return {
      x: b.left + ((g.x + g.w / 2) / 480) * b.width,
      y: b.top + ((g.y + g.h / 2) / 480) * b.height,
    };
  });
  await page.mouse.move(point.x, point.y);
  await expect(debug(page)).toHaveAttribute('data-tooltip', /.+/);
});

test('Continue runs the agent and files real work into the thread', async ({ page, request }) => {
  await request.post('http://localhost:8787/api/dev/reset');
  await page.goto('/emulator/index.html');
  await waitForScreen(page, 'homescreen');
  await tapRegion(page, 'proj:0');
  await waitForScreen(page, 'project');
  await tapRegion(page, 'task:t5');
  await waitForScreen(page, 'thread');

  await tapRegion(page, 'continue');
  await expect
    .poll(
      async () => {
        const snap = await (await request.get('http://localhost:8787/api/device/dev-demo/snapshot')).json();
        const th = snap.threads.find((t: { todo_id: string }) => t.todo_id === 't5');
        return th?.messages.length ?? 0;
      },
      { timeout: 150_000 },
    )
    .toBeGreaterThan(2);
});

test('asking Pip streams a live answer onto the screen', async ({ page, request }) => {
  test.skip((await request.get('http://localhost:8787/api/llm/health')).status() !== 200, 'ollama not available');

  await waitForScreen(page, 'homescreen');
  await page.locator('#prompt').fill('Name one colour. Reply with one word.');
  await page.locator('#prompt').press('Enter');

  await waitForScreen(page, 'agent');
  await expect
    .poll(async () => Number(await debug(page).getAttribute('data-answer')), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__os.streaming), { timeout: 30_000 }).toBe(false);

  const answer = await page.evaluate(() => window.__os.answer);
  expect(answer.trim().length).toBeGreaterThan(0);
});
