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

test('AI results fill in facts, but thresholds and urgent text stay in code', () => {
  const s = E.createSession(); s.start();
  const r = s.say('I have been burning up all night, it was 102.1', { fever: true, temp_f: 102.1, onset: 'since last night', chills: null, meds: null, pain: null, nausea: null, fatigue: null, breath: null, intake: null, other_symptoms: ['Cough'], emergency_terms: [], patient_question: null, ack: 'I am sorry you are feeling rough.' });
  assert.equal(s.state.facts.temp, 102.1); assert.equal(r.urgent[0].kind, 'call'); assert.match(r.replies[0].text, /call .*now/i);
  assert.ok(s.entries().some(e => e.key === 'other' && e.value.includes('cough')));
});
test('a model that says something unsafe is ignored and out-of-range values are dropped', () => {
  const n = E.normalizeAI({ fever: false, temp_f: 300, pain: 14, nausea: 4, ack: 'You should take 500 mg of Tylenol', other_symptoms: 'x', emergency_terms: [], patient_question: null, extra: 'ignored' });
  assert.equal(n.ack, null); assert.equal(n.found.pain, undefined); assert.equal(n.found.temp, undefined); assert.equal(n.found.nausea, 4); assert.equal(n.found.extra, undefined);
});
test('a patient question is recorded, answered with a no-advice line, and flagged', () => {
  const s = E.createSession(); s.start();
  const r = s.say('Should I take Tylenol for this?', { fever: null, temp_f: null, onset: null, chills: null, meds: null, pain: null, nausea: null, fatigue: null, breath: null, intake: null, other_symptoms: [], emergency_terms: [], patient_question: 'Should I take Tylenol for this?', ack: null });
  assert.match(r.replies[0].text, /can't give medical advice/); assert.ok(s.entries().some(e => e.key === 'question')); assert.ok(s.flags().some(f => /asked/.test(f.text)));
});
test('emergency words from the model trigger the 911 message even if keywords miss them', () => {
  const s = E.createSession(); s.start();
  const r = s.say('my chest feels like an elephant is sitting on it', { fever: null, temp_f: null, onset: null, chills: null, meds: null, pain: null, nausea: null, fatigue: null, breath: null, intake: null, other_symptoms: [], emergency_terms: ['elephant on chest'], patient_question: null, ack: null });
  assert.equal(r.urgent[0].kind, 'emergency'); assert.match(r.replies[0].text, /911/);
});
test('scripted fallback repeats back what it heard, records only stated numbers, and still flags', () => {
  const s = E.createSession(); s.start();
  const r = s.say('Pretty rough. I threw up twice, my pain is a 7, and I can barely eat.');
  assert.match(r.replies[0].text, /noted pain 7 of 10, eating or drinking less, vomiting twice/);
  const keys = s.entries().map(e => e.key); for (const k of ['pain', 'intake', 'other']) assert.ok(keys.includes(k));
  assert.ok(!keys.includes('nausea'), 'no nausea score was said');
  assert.ok(s.flags().some(f => /Pain 7/.test(f.text)));
});
test('described symptoms are never turned into scores, from the script or the model', () => {
  const s = E.createSession(); s.start();
  s.say('I am very tired, a bit queasy and short of breath', { fatigue: 7, nausea: 3, breath: 6, pain: 5, fever: null, temp_f: 101, other_symptoms: [], emergency_terms: [] });
  const f = s.state.facts; for (const k of ['fatigue', 'nausea', 'breath', 'pain', 'temp']) assert.equal(f[k], undefined, k);
  assert.ok(s.entries().find(e => e.key === 'other').value.includes('short of breath'));
});
test('an explicit none still records zero, and a stated number from the model is kept', () => {
  const s = E.createSession(); s.start();
  s.say('No pain at all, and my nausea is a 4', { pain: 0, nausea: 4, fatigue: 8, fever: null, other_symptoms: [], emergency_terms: [] });
  assert.equal(s.state.facts.pain, 0); assert.equal(s.state.facts.nausea, 4); assert.equal(s.state.facts.fatigue, undefined);
});
// Fixed urgent rules: these must hold with no model at all.
const kind = (text, ai) => { const s = E.createSession(); s.start(); const r = s.say(text, ai); return { kinds: r.urgent.map(u => u.kind), s }; };
test('denied symptoms do not send the patient to 911', () => {
  for (const t of ['No chest pain and no trouble breathing today', 'I have no chest pain or trouble breathing', 'Denies chest pain, no shortness of breath', 'I have not had any fainting or confusion',
    'My mother had chest pain last year but I am fine today', 'No fever, no chills, no bleeding'])
    assert.deepEqual(kind(t).kinds.filter(k => k === 'emergency'), [], t);
});
test('a real emergency is never hidden by a denial elsewhere in the sentence', () => {
  for (const t of ['No fever but I have chest pain', 'No fever, chest pain since lunch', 'I do not have a fever and my chest hurts', 'I have no cough but I cannot catch my breath',
    "I don't think I can breathe", 'No chest pain earlier, but now I have a tight pressure in my chest', 'My wife says I keep asking the same thing', 'Mostly okay. Oh and my chest has been hurting since lunch and I feel sweaty'])
    assert.ok(kind(t).kinds.includes('emergency'), t);
});
test('widened emergency wording is caught by the rules alone', () => {
  for (const t of ['I have a tight pressure in my chest, like an elephant is sitting on me', 'I do not know what day it is', 'I feel faint and my chest hurts', 'I passed out in the kitchen', "My nose won't stop bleeding, I soaked three towels", 'I have been throwing up blood', 'I am so confused today'])
    assert.ok(kind(t).kinds.includes('emergency'), t);
});
test('a model cannot raise an alarm from a denied phrase, but can still add a real one', () => {
  assert.deepEqual(kind('No chest pain and no trouble breathing today', { emergency_terms: ['chest pain', 'trouble breathing'] }).kinds, []);
  assert.ok(kind('No chest pain but my left arm is crushing', { emergency_terms: ['arm'] }).kinds.includes('emergency'), 'term not in a denied phrase stands');
  assert.ok(kind('No fever but I have chest pain', { emergency_terms: ['chest pain'] }).kinds.includes('emergency'));
});
test('numbers beside other measurements are not temperatures', () => {
  for (const t of ['My heart rate was 96', 'I took 100 mg of ibuprofen', 'pulse 98 this morning', 'my oxygen was 97 on the watch', 'I weigh 99 pounds now', 'I took 2 Tylenol at 8 and my heart rate was 96 on the watch']) {
    const { s } = kind(t, { temp_f: 96, fever: true }); assert.equal(s.state.facts.temp, undefined, t); assert.equal(s.state.facts.fever, undefined, t);
  }
  const ok = kind('my thermometer said 101.3 this morning').s; assert.equal(ok.state.facts.temp, 101.3);
  assert.equal(kind('I had a fever of 100.9').s.state.facts.temp, 100.9);
});
test('vague or tricky phrasing around "no", "not" and "never" still escalates', () => {
  for (const t of ["I've never had chest pain like this", "It's not just chest pain", 'I could not stop the chest pain', "There's no relief from the chest pain", "Not sure if it's chest pain but it is tight",
    'I have never had this much chest pain', 'No one believes me but I have chest pain', 'my wife thinks it is chest pain', 'It is not getting better, the chest pain', 'I cannot ignore this chest pain any more', 'No medicine helps the chest pain'])
    assert.ok(kind(t).kinds.includes('emergency'), t);
});
test('clear denials still pass, including carried across "or"', () => {
  for (const t of ['No chest pain or trouble breathing', 'I do not have any chest pain', "I haven't had any new chest pain", 'Without any trouble breathing', 'Denies fainting', 'not having any chest pain today'])
    assert.deepEqual(kind(t).kinds.filter(k => k === 'emergency'), [], t);
});
