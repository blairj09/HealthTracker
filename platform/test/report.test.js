const test = require('node:test'), assert = require('node:assert');
const R = require('../core/report.js'), P = require('../core/policy.js');
const NOW = new Date('2026-12-15T12:00:00').getTime();
const s = { id: 's', title: 'Daily', version: { questions: [{ id: 'pain', type: 'scale10', prompt: 'Pain', alertAt: 7 }, { id: 'f', type: 'yesno', prompt: 'Fever?', alertAt: true }, { id: 'n', type: 'text', prompt: 'x' }] } };
const rs = [0, 1, 2, 20].map((d, i) => ({ id: i, set_id: 's', ts: NOW - d * P.DAY, answers: { pain: [8, 4, 2, 9][i], f: i === 0 }, note: i === 1 ? '<b>hi</b>' : null }));
test('collect respects the period and computes stats and flags', () => {
  const d = R.collect({ sets: [s], responses: rs, days: 7, now: NOW });
  assert.equal(d.count, 3);
  const pain = d.blocks[0].qs.find(x => x.q.id === 'pain');
  assert.deepEqual([pain.avg, pain.min, pain.max, pain.flagged, pain.latest], [4.7, 2, 8, 1, 8]);
  assert.equal(d.blocks[0].qs.length, 2);
});
test('html escapes notes and csv has one row per answer', () => {
  const d = R.collect({ sets: [s], responses: rs, days: 7, now: NOW });
  assert.ok(R.html(d, { now: NOW }).includes('&lt;b&gt;hi'));
  assert.equal(R.csv([s], rs).split('\n').length, 1 + 4 * 2);
});
