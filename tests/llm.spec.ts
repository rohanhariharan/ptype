import { test, expect } from '@playwright/test';

const API = 'http://localhost:8787';

test.describe('llm endpoint', () => {
  test('generates dynamic text for a prompt', async ({ request }) => {
    test.skip((await request.get(`${API}/api/llm/health`)).status() !== 200, 'ollama not available');

    const res = await request.post(`${API}/api/llm`, {
      data: { prompt: 'Invent a name for a colour. Reply with just the name.', numPredict: 16 },
      timeout: 60_000,
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(typeof body.text).toBe('string');
    expect(body.text.trim().length).toBeGreaterThan(0);
    expect(body.text.toLowerCase()).not.toContain('invent a name for a colour');
    expect(body.model).toBeTruthy();
  });

  test('different prompts produce different generated data', async ({ request }) => {
    test.skip((await request.get(`${API}/api/llm/health`)).status() !== 200, 'ollama not available');

    const one = await (
      await request.post(`${API}/api/llm`, { data: { prompt: 'Name one fruit.', numPredict: 12 }, timeout: 60_000 })
    ).json();
    const two = await (
      await request.post(`${API}/api/llm`, { data: { prompt: 'Name one planet.', numPredict: 12 }, timeout: 60_000 })
    ).json();

    expect(one.text.trim()).not.toHaveLength(0);
    expect(two.text.trim()).not.toHaveLength(0);
    expect(one.text.trim().toLowerCase()).not.toBe(two.text.trim().toLowerCase());
  });

  test('streams tokens as server-sent events', async ({ request }) => {
    test.skip((await request.get(`${API}/api/llm/health`)).status() !== 200, 'ollama not available');

    const res = await request.post(`${API}/api/llm/stream`, {
      data: { prompt: 'Count slowly: one, two, three, four.', numPredict: 24 },
      timeout: 60_000,
    });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/event-stream');

    const body = await res.text();
    const tokens = body
      .split('\n\n')
      .map((s) => s.replace(/^data: /, '').trim())
      .filter((s) => s && s !== '[DONE]')
      .map((s) => {
        try {
          return (JSON.parse(s) as { token?: string }).token ?? '';
        } catch {
          return '';
        }
      })
      .filter(Boolean);

    expect(tokens.length).toBeGreaterThan(1);
    expect(tokens.join('').trim().length).toBeGreaterThan(0);
  });

  test('the tool stream sends the answer once', async ({ request }) => {
    test.skip((await request.get(`${API}/api/llm/health`)).status() !== 200, 'ollama not available');

    // The answer is streamed live as it is generated; the end of the turn must
    // not send it a second time. This regression showed up as two identical
    // halves on every plain chat reply.
    const res = await request.post(`${API}/api/llm/stream`, {
      data: {
        tools: true,
        messages: [
          { role: 'user', content: 'Reply with exactly this phrase and nothing else: the quick brown fox jumps over the lazy dog.' },
        ],
        numPredict: 48,
      },
      timeout: 90_000,
    });
    expect(res.status()).toBe(200);

    const body = await res.text();
    const text = body
      .split('\n\n')
      .map((s) => s.replace(/^data: /, '').trim())
      .filter((s) => s && s !== '[DONE]')
      .map((s) => {
        try {
          return (JSON.parse(s) as { token?: string }).token ?? '';
        } catch {
          return '';
        }
      })
      .join('');
    const phrase = 'quick brown fox';
    expect(text.toLowerCase().split(phrase).length - 1).toBeLessThanOrEqual(1);
  });

  test('honours a system prompt override', async ({ request }) => {
    test.skip((await request.get(`${API}/api/llm/health`)).status() !== 200, 'ollama not available');

    const res = await request.post(`${API}/api/llm`, {
      data: { prompt: 'ping', system: 'You must reply with exactly one word: PONG', numPredict: 8 },
      timeout: 60_000,
    });
    expect(res.status()).toBe(200);
    const { text } = await res.json();
    expect(text.toLowerCase()).toContain('pong');
  });
});
