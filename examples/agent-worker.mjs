// Personal Cloudflare Worker. Configure the secrets and model as described in README.md.
const origin = 'https://skychik.github.io';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
};
const fail = status => new Response(null, { status, headers });

async function authorized(request, token) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const digest = text => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const [actual, expected] = await Promise.all([digest(auth.slice(7)), digest(token)]);
  return crypto.subtle.timingSafeEqual(actual, expected);
}

export default {
  async fetch(request, env) {
    if (request.headers.get('Origin') !== origin) return fail(403);
    if (request.method === 'OPTIONS') return fail(204);
    if (request.method !== 'POST') return fail(405);
    if (!env.AGENT_TOKEN || env.AGENT_TOKEN.length < 32 || !env.OPENAI_API_KEY ||
        env.AGENT_TOKEN === env.OPENAI_API_KEY || !env.MODEL) return fail(503);
    if (!await authorized(request, env.AGENT_TOKEN)) return fail(401);
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return fail(415);
    if (!request.body) return fail(400);
    // A browser or intermediary can omit Content-Length.
    const bytes = new Uint8Array(65536);
    let size = 0, input;
    try {
      for await (const chunk of request.body) {
        if (size + chunk.length > bytes.length) return fail(413);
        bytes.set(chunk, size);
        size += chunk.length;
      }
      input = JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
    } catch {
      return fail(400);
    }
    if (typeof input?.prompt !== 'string' || !input.prompt.trim()) return fail(400);

    // The client cannot choose the provider, model, token budget or tools.
    try {
      const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST', redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.OPENAI_API_KEY },
        body: JSON.stringify({
          model: env.MODEL, store: false, max_completion_tokens: 1800,
          messages: [{ role: 'user', content: input.prompt }],
        }),
      });
      if (!upstream.ok) return fail(upstream.status === 429 ? 429 : 502);
      const choice = (await upstream.json()).choices?.[0];
      const answer = choice?.message?.content;
      if (choice?.finish_reason !== 'stop' || typeof answer !== 'string' || !answer.trim()) return fail(502);
      return Response.json({ answer }, { headers });
    } catch {
      return fail(502);
    }
  },
};
