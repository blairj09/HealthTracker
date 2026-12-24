const test = require('node:test'), assert = require('node:assert');
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }; };
globalThis.localStorage = mem();
const S = require('../core/store.js');
const NOW = new Date('2026-12-15T12:00:00').getTime();
const fresh = () => { S.reset(); S.init(NOW); };

test('personal set exists and doctor sets are hidden until a link is accepted', () => {
  fresh();
  assert.deepEqual(S.mySets().map(s => s.title), ['Daily check-in']);
});
test('full loop: doctor builds set, invites, patient accepts, answers, doctor sees only what is shared', () => {
  fresh();
  const s = S.saveSet({ title: 'Chemo week', cadence: { perDay: 1 }, questions: [{ id: 'nausea', type: 'scale10', prompt: 'Nausea', alertAt: 6 }, { id: 'hr', type: 'number', prompt: 'HR', source: 'device' }] });
  const code = S.createInvite([s.id], 'Pat');
  const pv = S.previewInvite(code.toLowerCase());
  assert.equal(pv.sets[0].questions.length, 2);
  S.acceptInvite(code, { notes: false, device: false, private: false });
  assert.ok(S.mySets().some(x => x.id === s.id));
  S.addResponse(s.id, { nausea: 7, hr: 99 }, 'rough');
  S.addResponse(S.mySets()[0].id, { fatigue: 4 }, 'private note');
  const me = S.patientData('me');
  assert.equal(me.visible.length, 1);
  assert.equal(me.visible[0].note, null); assert.ok(!('hr' in me.visible[0].answers));
  assert.equal(me.flags[0].id, 'nausea');
  assert.equal(S.log.length, 1);
  assert.throws(() => S.previewInvite(code), /not found/);
});
test('pausing a link hides the patient from the doctor and removes the assigned set', () => {
  fresh();
  const s = S.practiceSets()[0], code = S.createInvite([s.id], '');
  const l = S.acceptInvite(code, { notes: true, device: true });
  S.updateLink(l.id, { status: 'paused' });
  assert.equal(S.roster().find(r => r.id === 'me').visible.length, 0);
  assert.ok(!S.mySets().some(x => x.id === s.id));
});
test('editing a set bumps the version and old answers keep their version', () => {
  fresh();
  const s = S.practiceSets()[0], old = S.curVer(s).id;
  S.saveSet({ id: s.id, title: s.title, cadence: s.cadence, questions: [...s.version.questions, { id: 'x', type: 'yesno', prompt: 'New?' }] });
  assert.equal(S.set(s.id).current_version, 2);
  assert.equal(S.ver(old).questions.length, s.version.questions.length);
});
test('sample patients produce flags and varied adherence', () => {
  fresh();
  const r = S.roster();
  assert.equal(r.length, 3);
  assert.ok(r.find(x => x.id === 'sp2').adherence < r.find(x => x.id === 'sp1').adherence);
});

test('backup round-trips and rejects other files', () => {
  fresh();
  S.addResponse(S.mySets()[0].id, { fatigue: 4 }, 'hi');
  const b = JSON.parse(JSON.stringify(S.exportBackup()));
  S.reset(); assert.equal(S.responses().length, 0);
  assert.equal(S.importBackup(b), 1); assert.equal(S.responses()[0].note, 'hi');
  assert.throws(() => S.importBackup({ app: 'other' }), /not a HowNow backup/);
  assert.throws(() => S.importBackup(null), /not a HowNow backup/);
});
test('backup nudge needs history and goes quiet after a backup', () => {
  fresh(); const id = S.mySets()[0].id;
  assert.equal(S.needsBackup(NOW), false);
  for (let i = 0; i < 3; i++) S.addResponse(id, { fatigue: i }, null);
  assert.equal(S.needsBackup(), true); S.markBackedUp(); assert.equal(S.needsBackup(), false);
});
