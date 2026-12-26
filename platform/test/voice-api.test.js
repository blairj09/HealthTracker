const test = require('node:test'), assert = require('node:assert');
const handler = require('../../site/api/voice-chat.js');
const call = async (method, body, env = {}, headers = {}) => {
  const old = { ...process.env }; Object.assign(process.env, { OPENROUTER_API_KEY: 'test-key', VERCEL_ENV: 'preview', DEMO_ACCESS_CODE: 'sesame' }, env); for (const k of Object.keys(env)) if (env[k] === undefined) delete process.env[k];
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(t) { this.body = t; } };
  try { await handler({ method, body, headers: { 'x-demo-code': 'sesame', 'x-forwarded-for': '1.2.3.' + Math.floor(Math.random() * 250), ...headers } }, res); } finally { for (const k of Object.keys(process.env)) if (!(k in old)) delete process.env[k]; Object.assign(process.env, old); }
  return { status: res.statusCode, json: JSON.parse(res.body) };
};
const good = { messages: [{ who: 'ai', text: 'Hello' }, { who: 'patient', text: 'I have a fever' }], facts: {}, pending: { ask: 'Any fever?' } };
const withFetch = async (impl, fn) => { const f = global.fetch; global.fetch = impl; try { return await fn(); } finally { global.fetch = f; } };

test('returns 404 on production even with a key', async () => assert.equal((await call('GET', null, { VERCEL_ENV: 'production' })).status, 404));
test('returns 404 when no key is set', async () => assert.equal((await call('GET', null, { OPENROUTER_API_KEY: undefined })).status, 404));
test('stays off when a key is set but no access code is', async () => assert.equal((await call('GET', null, { DEMO_ACCESS_CODE: undefined })).status, 404));
test('GET reports enabled and that a code is needed', async () => { const r = await call('GET'); assert.deepEqual([r.status, r.json.enabled, r.json.needsCode], [200, true, true]); });
test('rejects a missing or wrong access code', async () => { assert.equal((await call('POST', good, {}, { 'x-demo-code': '' })).status, 401); assert.equal((await call('POST', good, {}, { 'x-demo-code': 'no' })).status, 401); });
test('rejects bad shapes', async () => { assert.equal((await call('POST', { messages: [] })).status, 400); assert.equal((await call('POST', { messages: [{ who: 'ai', text: 'x' }] })).status, 400); });
test('sends a strict schema, zero-data-retention routing, and the key only in the header', async () => {
  let seen; await withFetch(async (url, init) => { seen = { url, init, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ choices: [{ message: { content: '{"fever":true}' } }] }) }; }, async () => {
    const r = await call('POST', good); assert.equal(r.status, 200); assert.equal(r.json.result.fever, true); });
  assert.equal(seen.url, 'https://openrouter.ai/api/v1/chat/completions'); assert.equal(seen.init.headers.authorization, 'Bearer test-key');
  assert.equal(seen.body.provider.zdr, true); assert.equal(seen.body.provider.require_parameters, true); assert.equal(seen.body.response_format.json_schema.strict, true); assert.ok(!JSON.stringify(seen.body).includes('test-key')); assert.equal(seen.body.max_tokens, 800, 'room for the full JSON answer; 400 cut about 4% of answers off');
});
test('truncates long messages and keeps only recent turns', async () => {
  let seen; await withFetch(async (u, init) => { seen = JSON.parse(init.body); return { ok: true, json: async () => ({ choices: [{ message: { content: '{}' } }] }) }; }, async () => {
    const msgs = Array.from({ length: 30 }, (_, i) => ({ who: i % 2 ? 'ai' : 'patient', text: 'x'.repeat(5000) })); msgs.push({ who: 'patient', text: 'hi' }); await call('POST', { messages: msgs }); });
  assert.ok(seen.messages.length <= 15); assert.ok(seen.messages.every(m => m.content.length <= 700 || m.role === 'system'));
});
test('maps upstream errors and bad model output to errors the page can fall back from', async () => {
  await withFetch(async () => ({ ok: false, status: 500 }), async () => assert.equal((await call('POST', good)).status, 502));
  await withFetch(async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: 'not json' } }] }) }), async () => assert.equal((await call('POST', good)).status, 502));
  await withFetch(async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; }, async () => assert.equal((await call('POST', good)).status, 504));
});
test('returns OpenRouter status and its error message, nothing else, when upstream fails', async () => {
  await withFetch(async () => ({ ok: false, status: 404, json: async () => ({ error: { message: 'No endpoints found matching your data policy' } }) }), async () => {
    const r = await call('POST', good); assert.equal(r.status, 502); assert.equal(r.json.status, 404); assert.match(r.json.detail, /data policy/);
    assert.ok(!JSON.stringify(r.json).includes('test-key')); assert.ok(!JSON.stringify(r.json).includes('fever'));
  });
});
test('sends no temperature, and retries once without require_parameters on a 404 while keeping zdr', async () => {
  const seen = [];
  await withFetch(async (u, init) => { const b = JSON.parse(init.body); seen.push(b); return seen.length === 1 ? { ok: false, status: 404, json: async () => ({ error: { message: 'No endpoints found' } }) } : { ok: true, json: async () => ({ choices: [{ message: { content: '{"fever":true}' } }] }) }; }, async () => {
    const r = await call('POST', good); assert.equal(r.status, 200); assert.equal(r.json.result.fever, true);
  });
  assert.equal(seen.length, 2); assert.ok(seen.every(b => !('temperature' in b) && b.provider.zdr === true));
  assert.equal(seen[0].provider.require_parameters, true); assert.equal(seen[1].provider.require_parameters, undefined);
});
test('a cut-off answer (finish_reason length) is an error the page falls back from', async () => {
  await withFetch(async () => ({ ok: true, json: async () => ({ choices: [{ finish_reason: 'length', message: { content: '{"fever":tr' } }] }) }), async () => { const r = await call('POST', good); assert.equal(r.status, 502); assert.equal(r.json.error, 'parse'); });
});
