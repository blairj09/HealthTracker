const test = require('node:test'), assert = require('node:assert');
const P = require('../core/policy.js');
const NOW = new Date('2026-12-15T12:00:00').getTime(), D = P.DAY;
const setA = { id: 'A', practice_id: 'P', cadence: { perDay: 2 } }, mine = { id: 'M', practice_id: null, cadence: { perWeek: 1 } };
const vA = { id: 'vA', set_id: 'A', questions: [{ id: 'pain', type: 'scale10', alertAt: 7 }, { id: 'hr', type: 'number', source: 'device' }, { id: 'fever', type: 'yesno', alertAt: true }] };
const vM = { id: 'vM', set_id: 'M', questions: [{ id: 'mood', type: 'scale5' }] };
const r = (set_id, version_id, ago, answers, note) => ({ id: set_id + ago, set_id, version_id, ts: NOW - ago * D, answers, note });
const link = (o = {}) => ({ practice_id: 'P', status: 'active', set_ids: ['A'], share_notes: true, share_device: true, share_private: false, ...o });
const rs = [r('A', 'vA', 1, { pain: 8, hr: 90, fever: false }, 'rough'), r('M', 'vM', 1, { mood: 2 }, 'secret')];

test('progress counts answers in the window', () => {
  assert.deepEqual(P.progress(setA, [r('A', 'vA', 0, {})], NOW), { done: 1, n: 2, due: true, window: 'today' });
  assert.equal(P.progress(mine, [r('M', 'vM', 3, {})], NOW).due, false);
});
test('clinician sees only assigned sets; private only after opt-in', () => {
  assert.deepEqual(P.visibleToClinician(link(), rs, [setA, mine], [vA, vM]).map(x => x.set_id), ['A']);
  assert.equal(P.visibleToClinician(link({ share_private: true }), rs, [setA, mine], [vA, vM]).length, 2);
});
test('notes and device values respect sharing choices', () => {
  const v = P.visibleToClinician(link({ share_notes: false, share_device: false }), rs, [setA, mine], [vA, vM])[0];
  assert.equal(v.note, null); assert.ok(!('hr' in v.answers)); assert.equal(v.answers.pain, 8);
});
test('paused or revoked links show nothing', () => {
  for (const status of ['paused', 'revoked']) assert.equal(P.visibleToClinician(link({ status }), rs, [setA], [vA]).length, 0);
});
test('flags use clinician thresholds', () => {
  assert.deepEqual(P.flagsFor(vA, rs[0]).map(q => q.id), ['pain']);
  assert.deepEqual(P.flagsFor(vA, { answers: { pain: 2, fever: true } }).map(q => q.id), ['fever']);
});
test('streak and adherence', () => {
  const x = [0, 1, 2, 4].map(a => r('A', 'vA', a, {}));
  assert.equal(P.streak(x, NOW), 3); assert.equal(P.adherence(x, 7, NOW), 4 / 7);
});
test('choice answers convert to their index', () => {
  assert.equal(P.num({ type: 'choice', options: [{ v: 'on' }, { v: 'break' }] }, 'break'), 1);
});
test('forgiving number entry', () => {
  const temp = { type: 'number', min: 90, max: 110, step: 0.1, normal: [95, 102] };
  assert.equal(P.parseNumber(temp, '986').v, 98.6);
  assert.equal(P.parseNumber(temp, ' 101,2 ').v, 101.2);
  assert.equal(P.parseNumber(temp, '98.6').unusual, null);
  assert.equal(P.parseNumber(temp, '104.5').unusual, 'high');
  assert.equal(P.parseNumber(temp, '1045').v, 104.5);
  assert.ok(P.parseNumber(temp, 'abc').bad);
  assert.ok(P.parseNumber(temp, '').empty);
  assert.equal(P.parseNumber({ type: 'number', min: 30, max: 220 }, '72').v, 72);
});
