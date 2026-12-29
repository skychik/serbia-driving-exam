import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import worker from '../examples/agent-worker.mjs';

// Cloudflare provides this extension to Web Crypto.
crypto.subtle.timingSafeEqual = timingSafeEqual;
const origin = 'https://skychik.github.io';
const env = { AGENT_TOKEN: 'test'.repeat(10), MODEL: 'test-model', OPENAI_API_KEY: 'test-upstream' };
function send({ method = 'POST', token = env.AGENT_TOKEN, from = origin, prompt = 'почему?' } = {}) {
  return worker.fetch(new Request('https://agent.example/ask', {
    method, headers: { Origin: from, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify({ prompt, model: 'ignore-me' }) : null,
  }), env);
}

test('only the configured origin and token can call the model', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.error());
  const preflight = await send({ method: 'OPTIONS', token: '' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Authorization, Content-Type');
  assert.equal((await send({ from: 'https://other.example' })).status, 403);
  const denied = await send({ token: 'wrong' });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal((await send({ prompt: ' ' })).status, 400);
  assert.equal((await send({ prompt: 'м'.repeat(33000) })).status, 413);
  assert.equal(upstream.mock.calls.length, 0);
});

test('server controls model and upstream secret, and returns only the answer', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({
    choices: [{ finish_reason: 'stop', message: { content: 'Ответ' } }], private: 'ignored',
  }));
  const response = await send();
  assert.deepEqual(await response.json(), { answer: 'Ответ' });
  const [url, init] = upstream.mock.calls[0].arguments;
  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(init.headers.Authorization, 'Bearer ' + env.OPENAI_API_KEY);
  assert.equal(JSON.parse(init.body).model, env.MODEL);
  assert.deepEqual(JSON.parse(init.body).messages, [{ role: 'user', content: 'почему?' }]);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('upstream errors do not expose private text or partial answers', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => new Response('private', { status: 429 }));
  const limited = await send();
  assert.equal(limited.status, 429);
  assert.equal(await limited.text(), '');
  upstream.mock.mockImplementation(async () => Response.json({
    choices: [{ finish_reason: 'length', message: { content: 'incomplete' } }],
  }));
  assert.equal((await send()).status, 502);
});
