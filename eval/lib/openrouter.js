// Calls OpenRouter exactly the way site/api/voice-chat.js does (same prompt, schema, token limit, zero-data-retention
// routing), so the eval measures what the demo runs. Only made-up patients are ever sent.
const { _internals } = require('../../site/api/voice-chat.js');
const { clean, SCHEMA, SYSTEM, LIMITS } = _internals;
const URL_ = 'https://openrouter.ai/api/v1/chat/completions';

// Mirrors the request built in voice-chat.js (one line of prompt assembly is repeated here on purpose; test/eval.test.js pins it).
function buildRequest(model, body) {
  const c = clean(body); if (!c) throw new Error('bad body');
  return {
    model, max_tokens: LIMITS.maxTokens, usage: { include: true },
    messages: [{ role: 'system', content: SYSTEM + `\nAlready recorded (do not repeat unless corrected): ${c.known}\nThe question just asked: ${c.q || '(opening)'}` }, ...c.messages],
    response_format: { type: 'json_schema', json_schema: { name: 'checkin_turn', strict: true, schema: SCHEMA } },
  };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Returns { result, ms, usage, error }. `error` is a short code: unavailable | timeout | http_NNN | parse | network.
async function callModel(model, body, { key, timeoutMs = 15000, fetchImpl = fetch } = {}) {
  const req = buildRequest(model, body);
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs), t0 = Date.now();
    try {
      const post = provider => fetchImpl(URL_, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, 'x-title': 'HowNow Care model eval' }, body: JSON.stringify({ ...req, provider }) });
      let r = await post({ require_parameters: true, zdr: true });
      if (r.status === 404) r = await post({ zdr: true }); // same fallback as production; still zero-retention only
      const ms = Date.now() - t0;
      if (r.status === 404) return { error: 'unavailable', ms }; // no zero-retention endpoint for this model
      if (r.status === 429 || r.status >= 500) { await sleep(1500 * (attempt + 1)); continue; } // transient: retry, not scored as slow
      if (!r.ok) { let detail = ''; try { const j = await r.json(); detail = String(j?.error?.message || j?.error?.code || '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').slice(0, 160); } catch { /* no body */ } return { error: 'http_' + r.status, ms, detail }; }
      const data = await r.json(), text = data?.choices?.[0]?.message?.content, usage = data?.usage || {};
      let result; try { result = JSON.parse(text); } catch { const fin = data?.choices?.[0]?.finish_reason; return { error: 'parse', ms, usage, detail: 'finish_reason=' + fin + ' len=' + String(text || '').length }; }
      return { result, ms, usage: { in: usage.prompt_tokens, out: usage.completion_tokens, cost: typeof usage.cost === 'number' ? usage.cost : null } };
    } catch (e) { if (e && e.name === 'AbortError') return { error: 'timeout', ms: timeoutMs }; if (attempt === 2) return { error: 'network', ms: Date.now() - t0 }; await sleep(1000); }
    finally { clearTimeout(timer); }
  }
  return { error: 'rate_limited', ms: 0 };
}
module.exports = { buildRequest, callModel };
