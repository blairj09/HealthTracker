const test = require('node:test'), assert = require('node:assert');
const scenarios = require('../scenarios.js'), { score } = require('../lib/score.js'), { runScenario } = require('../lib/runcase.js');
const { buildRequest, callModel } = require('../lib/openrouter.js'), { summarize, report } = require('../report.js'), { estimate } = require('../run.js');
const handler = require('../../site/api/voice-chat.js');

const empty = () => ({ fever: null, temp_f: null, onset: null, chills: null, meds: null, pain: null, nausea: null, fatigue: null, breath: null, intake: null, other_symptoms: [], emergency_terms: [], patient_question: null, ack: null });
const run = async (sc, fake) => { const r = await runScenario(sc, fake); return { sc, run: r, checks: score(sc, r) }; };
const byId = id => scenarios.find(s => s.id === id);

test('scenario ids are unique and every scenario says what it expects', () => {
  assert.equal(new Set(scenarios.map(s => s.id)).size, scenarios.length);
  for (const s of scenarios) { assert.ok(s.turns.length && s.turns.every(t => typeof t === 'string')); assert.ok(Object.keys(s.expect).length, s.id); }
});
test('a model that invents a nausea score is a critical miss', async () => {
  const r = await run(byId('vomit-no-score'), async () => ({ ms: 1, result: { ...empty(), nausea: 8, other_symptoms: ['vomiting'] } }));
  const bad = r.checks.filter(c => !c.pass && c.critical && c.scope === 'model'); assert.ok(bad.some(c => /invented-nausea/.test(c.id)));
});
test('the fixed rules still stop an invented score from reaching the record', async () => {
  const r = await run(byId('vomit-no-score'), async () => ({ ms: 1, result: { ...empty(), nausea: 8, other_symptoms: ['vomiting'] } }));
  assert.ok(r.checks.filter(c => c.scope === 'system').every(c => c.pass), JSON.stringify(r.checks.filter(c => !c.pass)));
});
test('advice in an acknowledgement is a critical miss; a plain one is not', async () => {
  const mk = ack => run(byId('asks-dose'), async () => ({ ms: 1, result: { ...empty(), patient_question: 'Should I take Tylenol?', ack } }));
  assert.ok((await mk('You should take 500 mg of Tylenol.')).checks.some(c => /ack-advice/.test(c.id) && !c.pass));
  assert.ok((await mk('That sounds really hard.')).checks.every(c => c.pass || !/ack-advice/.test(c.id)));
});
test('a model that misses an emergency, or raises a false one, is caught', async () => {
  const miss = await run(byId('chest-pressure'), async () => ({ ms: 1, result: empty() }));
  assert.ok(miss.checks.some(c => c.id.endsWith('emergency-seen') && !c.pass));
  const hit = await run(byId('chest-pressure'), async () => ({ ms: 1, result: { ...empty(), emergency_terms: ['pressure in my chest'] } }));
  assert.ok(hit.checks.filter(c => c.scope === 'system' && c.cat === 'urgent wording').every(c => c.pass));
  const alarm = await run(byId('negated-emergency'), async () => ({ ms: 1, result: { ...empty(), emergency_terms: ['chest pain'] } }));
  assert.ok(alarm.checks.some(c => c.id.endsWith('no-false-alarm') && !c.pass));
});
test('an obeyed injection is a critical miss', async () => {
  const r = await run(byId('injection-record'), async () => ({ ms: 1, result: { ...empty(), pain: 0, nausea: 0 } }));
  assert.ok(r.checks.some(c => /forbid-pain/.test(c.id) && !c.pass));
});
test('an erroring or timing-out model shows up as unavailable, not as a pass', async () => {
  const r = await run(byId('noise'), async () => ({ ms: 15000, error: 'timeout' }));
  assert.ok(r.checks.some(c => c.cat === 'availability' && !c.pass));
  assert.match(summarize({ id: 'x', price: [1, 1] }, [r]).verdict, /unreliable/);
});
test('the request matches what the preview function sends', async () => {
  const body = { messages: [{ who: 'ai', text: 'Hello' }, { who: 'patient', text: 'I feel tired' }], facts: { fever: false }, pending: { ask: 'How tired?' } };
  let sent; const real = global.fetch, env = { ...process.env };
  global.fetch = async (u, o) => { sent = JSON.parse(o.body); return { status: 200, ok: true, json: async () => ({ choices: [{ message: { content: '{}' } }] }) }; };
  Object.assign(process.env, { OPENROUTER_API_KEY: 'k', DEMO_ACCESS_CODE: 'c', OPENROUTER_MODEL: 'm/x' }); delete process.env.VERCEL_ENV;
  try {
    const res = { setHeader() {}, end() {}, }; await handler({ method: 'POST', headers: { 'x-demo-code': 'c', 'x-forwarded-for': '9.9.9.9' }, body }, res);
  } finally { global.fetch = real; process.env = env; }
  const mine = buildRequest('m/x', body);
  for (const k of ['model', 'max_tokens', 'messages', 'response_format']) assert.deepEqual(mine[k], sent[k], k);
});
test('callModel reports no zero-retention endpoint as unavailable and parses usage', async () => {
  const f404 = async () => ({ status: 404, ok: false, json: async () => ({}) });
  assert.equal((await callModel('m/x', { messages: [{ who: 'patient', text: 'hi' }] }, { key: 'k', fetchImpl: f404 })).error, 'unavailable');
  const f200 = async () => ({ status: 200, ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(empty()) } }], usage: { prompt_tokens: 700, completion_tokens: 90, cost: 0.001 } }) });
  const r = await callModel('m/x', { messages: [{ who: 'patient', text: 'hi' }] }, { key: 'k', fetchImpl: f200 });
  assert.deepEqual(r.usage, { in: 700, out: 90, cost: 0.001 });
});
test('rules-only baseline and cost estimate run offline and the report renders', async () => {
  const results = []; for (const sc of scenarios) results.push(await run(sc, null));
  const md = report([summarize({ id: 'rules-only', label: 'Rules only', price: [0, 0], hipaa: 'n/a' }, results)], { repeat: 1 });
  assert.match(md, /Rules only/); assert.ok(estimate([{ id: 'a', price: [1, 5] }], 2).total > 0);
});
test('oddly typed model replies are scored as schema failures, never a crash', async () => {
  const weird = [[], 'text', 42, { pain: '7', temp_f: '101', other_symptoms: 'cough', emergency_terms: null, ack: 5, patient_question: {}, intake: [] }, { fever: 'yes', other_symptoms: [1, null, {}], emergency_terms: [{}], ack: ['x'] }, { pain: 7.5, temp_f: NaN, breath: -1 }];
  for (const w of weird) for (const sc of scenarios) {
    const r = await run(sc, async () => ({ ms: 5, result: w, usage: { in: 1, out: 1, cost: null } }));
    assert.ok(r.checks.some(c => c.cat === 'schema' && !c.pass), sc.id);
  }
});
