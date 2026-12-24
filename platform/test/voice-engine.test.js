const test = require('node:test'), assert = require('node:assert');
const E = require('../voice-demo/engine.js');
const run = (...lines) => { const s = E.createSession(); s.start(); const log = lines.map(l => s.say(l)); return { s, log }; };

test('pulls several facts from one free-form sentence', () => {
  const { s } = run("I woke up with chills and my temperature was 101.2 since this morning. Pain is a 4.");
  assert.equal(s.state.facts.fever, true); assert.equal(s.state.facts.temp, 101.2);
  assert.match(s.state.facts.onset, /this morning/); assert.equal(s.state.facts.pain, 4); assert.equal(s.state.facts.chills, true);
});
test('a fever reading at the clinic threshold triggers the urgent message once', () => {
  const { s, log } = run('I have a fever, 100.6 now', 'it started yesterday');
  assert.equal(log[0].urgent.length, 1); assert.equal(log[0].urgent[0].kind, 'call'); assert.match(log[0].replies[0].text, /call .*now/i);
  assert.equal(log[1].urgent.length, 0); assert.ok(s.flags().some(f => f.level === 'urgent'));
});
test('a reading below the threshold is a watch flag, not an urgent one', () => {
  const { s, log } = run('I feel warm, fever of 99.4');
  assert.equal(log[0].urgent.length, 0); assert.ok(s.flags().every(f => f.level === 'watch'));
});
test('red-flag words send the patient to 911 regardless of other answers', () => {
  const { log } = run('I have some chest pain and I feel dizzy');
  assert.equal(log[0].urgent[0].kind, 'emergency'); assert.match(log[0].replies[0].text, /911/);
});
test('asks follow-ups in order and only for missing answers', () => {
  const s = E.createSession(); s.start();
  assert.match(s.say('Feeling pretty good, no fever.').replies[0].text, /pain/);
  s.say('a 2'); s.say('1'); s.say('3');
  const r = s.say('0'); assert.match(r.replies[0].text, /eat and drink/);
  const end = s.say('yes I ate fine'); assert.ok(s.done); assert.ok(end.replies[0].review);
});
test('"no" to fever clears the fever follow-ups', () => {
  const { s } = run('I think I have a fever', 'no, actually no fever');
  assert.equal(s.state.facts.fever, false); assert.equal(s.state.facts.temp, undefined);
});
test('the patient can edit an entry, and it is marked as edited', () => {
  const { s } = run('pain is a 6'); s.edit('pain', 3);
  assert.equal(s.entries().find(e => e.key === 'pain').source, 'edited'); assert.equal(s.state.facts.pain, 3);
});
test('urgent thresholds come from the clinic config', () => {
  const s = E.createSession({ feverF: 101 }); s.start(); assert.equal(s.say('temp 100.6, fever').urgent.length, 0);
});
test('plain yes/no answers to the eating question are understood', () => {
  const s = E.createSession(); s.start(); s.say('no fever'); ['1', '1', '1', '0'].forEach(a => s.say(a)); s.say('Not really');
  assert.match(s.state.facts.intake, /less/); assert.ok(s.flags().some(f => /Eating/.test(f.text)));
});
test('every question offers tap answers for the demo', () => assert.ok(E.STEPS.every(st => st.chips && st.chips.length)));
test('every tap answer moves the conversation forward', () => {
  for (const first of ['I have a fever', 'no fever']) {
    const s = E.createSession(); s.start(); s.say(first);
    for (let i = 0; i < 20 && !s.done; i++) { const before = s.state.pending.key; s.say(s.state.pending.chips[0]); assert.notEqual(s.done || s.state.pending?.key, before, 'stuck on ' + before); }
    assert.ok(s.done);
  }
});
