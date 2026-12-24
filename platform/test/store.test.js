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

const Legacy = require('../core/legacy.js');
test('old app CSV (with commas, quotes and line breaks in notes) imports once and keeps every field', () => {
  fresh();
  const csv = 'timestamp,fatigue_1to5,fever,temp_f,on_meds,hr_bpm,note\n' +
    '2026-11-02T15:04:05.000Z,3,0,,1,72,"tired, a bit ""off"""\n' +
    '2026-11-03T15:04:05.000Z,5,1,101.2,0,,"line one\nline two"\n' +
    'bad,9,0,,1,,x\n';
  const { entries, skipped } = Legacy.parseLegacy(csv);
  assert.equal(entries.length, 2); assert.equal(skipped, 1);
  assert.equal(entries[0].note, 'tired, a bit "off"'); assert.equal(entries[1].note, 'line one\nline two');
  assert.deepEqual(S.importLegacy(entries), { added: 2, skipped: 0 });
  assert.deepEqual(S.importLegacy(entries), { added: 0, skipped: 2 });
  const rs = S.responses(); assert.equal(rs.length, 2);
  assert.deepEqual(rs[0].answers, { fatigue: 3, fever: false, meds: 'on', hr: 72 });
  assert.deepEqual(rs[1].answers, { fatigue: 5, fever: true, meds: 'break', temp: 101.2 });
  assert.ok(S.mySets().some(s => s.id === 'set-legacy'));
  const b = JSON.parse(JSON.stringify(S.exportBackup())); S.reset(); S.importBackup(b); assert.equal(S.responses().length, 2);
});
test('older CSV without a heart rate column, and the Google Sheet layout, both import', () => {
  const old = Legacy.parseLegacy('timestamp,fatigue_1to5,fever,temp_f,on_meds,note\n2026-10-01T10:00:00Z,2,0,,1,ok\n');
  assert.equal(old.entries[0].hr, null); assert.equal(old.entries[0].note, 'ok');
  const sheet = Legacy.parseLegacy('Date,Time,Fatigue (1-5),Fever,Temp (F),On meds,Heart rate (bpm),Note\n2026-10-02,08:30,4,Yes,100.5,Off,88,rough\n');
  const e = sheet.entries[0]; assert.equal(e.fever, true); assert.equal(e.onMeds, false); assert.equal(e.hr, 88); assert.equal(e.temp, 100.5);
  assert.throws(() => Legacy.parseLegacy('a,b\n1,2'), /not a HealthTracker export/);
});
