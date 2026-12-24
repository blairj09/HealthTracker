// Local store. It plays both roles on one device: the patient's own data, and a *demo* practice with
// sample patients so the doctor side can be shown without a server. Everything persists to localStorage.
// The Supabase schema in /supabase mirrors these shapes (sets, versions, responses, links, invites, log).
(function (root) {
  const P = root.Policy || require('./policy.js'), L = root.Library || require('./library.js');
  const KEY = 'ht-platform-v1', LEGACY = 'set-legacy', DEMO = 'demo-practice', DAY = P.DAY;
  const uid = () => (root.crypto?.randomUUID ? root.crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
  const lib = k => L.LIBRARY.find(x => x.key === k);
  let db, storage = root.localStorage;

  function mkSet(title, cadence, questions, extra = {}) {
    const id = extra.id || uid(), vid = extra.vid || uid();
    return { set: { id, practice_id: null, owner: 'me', title, cadence, current_version: 1, archived: false, ...extra.set }, ver: { id: vid, set_id: id, version: 1, questions } };
  }

  function seed() {
    const mine = mkSet('Daily check-in', { perDay: 1 }, structuredClone(lib('daily').questions));
    const onc = mkSet('Symptoms while on treatment', { perDay: 1 }, structuredClone(lib('oncology').questions), { id: 'set-onc', vid: 'ver-onc-1', set: { practice_id: DEMO, owner: 'demo-doc' } });
    const vit = mkSet('Vitals from my watch', { perDay: 1 }, structuredClone(lib('vitals').questions), { id: 'set-vit', vid: 'ver-vit-1', set: { practice_id: DEMO, owner: 'demo-doc' } });
    return {
      v: 1, profile: { name: '', onboarded: false }, settings: { remind: false, perDay: 3, from: '09:00', to: '20:00' },
      sets: [mine.set, onc.set, vit.set], versions: [mine.ver, onc.ver, vit.ver], responses: [],
      links: [], invites: [], log: [], practice: { id: DEMO, name: 'Demo Cancer Clinic', clinician: 'Dr. Rivera' },
    };
  }

  // Deterministic synthetic patients for the doctor demo. Never stored.
  function samplePatients(now) {
    const rng = s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const spec = [
      { id: 'sp1', name: 'Alex Morgan', seed: 11, adh: 0.95, base: 3, drift: 0.14, fever: 0.05, sets: ['set-onc', 'set-vit'], notes: { 20: 'Hardly slept, nauseous in the morning', 6: 'Mouth sores making it hard to eat', 2: 'Felt dizzy standing up' } },
      { id: 'sp2', name: 'Sam Patel', seed: 23, adh: 0.55, base: 2, drift: 0, fever: 0, sets: ['set-onc'], notes: { 9: 'Good week, walked every day' } },
      { id: 'sp3', name: 'Jordan Lee', seed: 37, adh: 0.85, base: 4, drift: -0.07, fever: 0.02, sets: ['set-onc', 'set-vit'], notes: {} },
    ];
    return spec.map(p => {
      const r = rng(p.seed), responses = [];
      for (let d = 29; d >= 0; d--) {
        if (r() > p.adh) continue;
        const lvl = Math.max(0, Math.min(9, p.base + p.drift * (29 - d) + (r() - .5) * 2.4)), j = () => Math.max(0, Math.min(10, Math.round(lvl + (r() - .5) * 3)));
        const ts = P.startOfDay(now) - d * DAY + (8 + Math.floor(r() * 4)) * 36e5, fever = r() < p.fever + (d < 3 && p.id === 'sp1' ? .4 : 0);
        if (p.sets.includes('set-onc')) responses.push({ id: `${p.id}-o${d}`, set_id: 'set-onc', version_id: 'ver-onc-1', ts, answers: { tired: j(), nausea: j(), pain: j(), appetite: j(), breath: Math.max(0, j() - 2), anxiety: j(), fever, meds: d % 21 < 14 ? 'on' : 'break' }, note: p.notes[d] || null });
        if (p.sets.includes('set-vit')) responses.push({ id: `${p.id}-v${d}`, set_id: 'set-vit', version_id: 'ver-vit-1', ts: ts + 6e4, answers: { hr: Math.round(66 + lvl * 3 + r() * 6), temp: +(97.8 + (fever ? 2.3 : r() * .8)).toFixed(1) }, note: null });
      }
      return { id: p.id, name: p.name, sample: true, link: { id: 'lnk-' + p.id, practice_id: DEMO, status: 'active', set_ids: p.sets, share_notes: p.id !== 'sp3', share_device: true, share_private: false, created_at: now - 40 * DAY }, responses };
    });
  }

  const S = {
    init(now = Date.now()) {
      try { db = JSON.parse(storage?.getItem(KEY)); } catch { db = null; }
      if (!db || db.v !== 1) db = seed();
      S.now = now; S.sample = samplePatients(now); return S;
    },
    save() { try { storage?.setItem(KEY, JSON.stringify(db)); } catch {} },
    reset() { storage?.removeItem(KEY); S.init(); },
    // Whole-device backup as a plain object, and the checked restore of one. Restore replaces everything.
    exportBackup() { return { app: 'hownow-care', exported_at: Date.now(), data: structuredClone(db) }; },
    importBackup(b) {
      const d = b && b.app === 'hownow-care' ? b.data : null;
      if (!d || d.v !== 1 || !['sets', 'versions', 'responses', 'links', 'invites', 'log'].every(k => Array.isArray(d[k])) || !d.profile || !d.settings) throw new Error('That file is not a HowNow backup.');
      db = structuredClone(d); S.save(); return db.responses.length;
    },
    // Brings in check-ins from the original HealthTracker app (see core/legacy.js). They land in their own personal
    // set that keeps every old field, so trends and the doctor summary read them like any other check-in.
    // Safe to run twice: an entry already present at the same moment is skipped.
    importLegacy(entries) {
      let s = db.sets.find(x => x.id === LEGACY);
      if (!s) {
        const m = mkSet('Earlier check-ins', { perDay: 1 }, [
          { id: 'fatigue', short: 'Tiredness', type: 'scale5', prompt: 'How tired do you feel right now?', emoji: true, labels: ['Not at all', 'A little', 'Some', 'Very', 'Wiped out'], alertAt: 5 },
          { id: 'fever', short: 'Fever', type: 'yesno', prompt: 'Do you have a fever?', alertAt: true },
          { id: 'temp', short: 'Temperature', type: 'number', prompt: 'Temperature', unit: '°F', min: 90, max: 110, step: 0.1, def: 98.6, normal: [95, 102], optional: true },
          { id: 'hr', short: 'Heart rate', type: 'number', prompt: 'Heart rate', unit: 'bpm', min: 30, max: 220, def: 70, normal: [40, 130], optional: true },
          { id: 'meds', short: 'Treatment', type: 'choice', prompt: 'Treatment right now', options: [{ v: 'on', label: 'On treatment' }, { v: 'break', label: 'On a break' }] },
        ], { id: LEGACY, vid: LEGACY + '-v1' });
        db.sets.push(s = m.set); db.versions.push(m.ver);
      }
      const have = new Set(db.responses.filter(r => r.set_id === LEGACY).map(r => r.ts)); let added = 0, skipped = 0;
      for (const e of entries) {
        if (have.has(e.ts)) { skipped++; continue; }
        const answers = { fatigue: e.fatigue, fever: !!e.fever, meds: e.onMeds === false ? 'break' : 'on' };
        if (e.temp != null) answers.temp = e.temp; if (e.hr != null) answers.hr = e.hr;
        S.addResponse(s.id, answers, e.note, e.ts); have.add(e.ts); added++;
      }
      return { added, skipped };
    },
    markBackedUp(ts = Date.now()) { db.settings.lastBackup = ts; S.save(); },
    // True when there is history worth protecting and no backup in the last 14 days.
    needsBackup(now = Date.now()) { return db.responses.length >= 3 && now - (db.settings.lastBackup || 0) > 14 * DAY; },
    get profile() { return db.profile; }, get settings() { return db.settings; }, get practice() { return db.practice; },
    get links() { return db.links; }, get log() { return db.log; },
    ver: id => db.versions.find(v => v.id === id),
    curVer: set => db.versions.find(v => v.set_id === set.id && v.version === set.current_version),
    set: id => db.sets.find(s => s.id === id),

    // ----- patient side -----
    // Personal sets plus those assigned through an active link.
    mySets() {
      const active = new Set(db.links.filter(l => l.status === 'active').flatMap(l => l.set_ids));
      return db.sets.filter(s => !s.archived && (s.owner === 'me' || (s.practice_id === DEMO && active.has(s.id)))).map(s => ({ ...s, version: S.curVer(s), shared: s.practice_id != null }));
    },
    responses: () => [...db.responses].sort((a, b) => a.ts - b.ts),
    addResponse(setId, answers, note, ts = Date.now()) {
      const s = S.set(setId), r = { id: uid(), set_id: setId, version_id: S.curVer(s).id, ts, answers, note: note?.trim() || null };
      db.responses.push(r); S.save(); return r;
    },
    deleteResponse(id) { db.responses = db.responses.filter(r => r.id !== id); S.save(); },
    setProfile(p) { Object.assign(db.profile, p); S.save(); },
    setSettings(p) { Object.assign(db.settings, p); S.save(); },

    previewInvite(code) {
      const inv = db.invites.find(i => i.code === String(code).trim().toUpperCase().replace(/[^A-Z0-9]/g, '') && i.status === 'open');
      if (!inv) throw new Error('That code was not found or has already been used.');
      return { code: inv.code, practice: db.practice.name, clinician: db.practice.clinician, sets: inv.set_ids.map(id => { const s = S.set(id); return { id, title: s.title, cadence: s.cadence, questions: S.curVer(s).questions }; }) };
    },
    acceptInvite(code, shares) {
      const pv = S.previewInvite(code), inv = db.invites.find(i => i.code === pv.code);
      let l = db.links.find(x => x.practice_id === DEMO);
      const patch = { status: 'active', share_notes: !!shares.notes, share_device: !!shares.device, share_private: !!shares.private };
      if (l) { Object.assign(l, patch); l.set_ids = [...new Set([...l.set_ids, ...inv.set_ids])]; }
      else db.links.push(l = { id: uid(), practice_id: DEMO, set_ids: [...inv.set_ids], created_at: Date.now(), ...patch });
      inv.status = 'used'; S.save(); return l;
    },
    updateLink(id, patch) { Object.assign(db.links.find(l => l.id === id), patch); S.save(); },

    // ----- doctor side (demo) -----
    practiceSets: () => db.sets.filter(s => s.practice_id === DEMO && !s.archived).map(s => ({ ...s, version: S.curVer(s) })),
    // Editing creates a new version; old answers keep pointing at the version that was asked.
    saveSet({ id, title, cadence, questions }) {
      let s = id && S.set(id);
      if (!s) { id = uid(); db.sets.push(s = { id, practice_id: DEMO, owner: 'demo-doc', title, cadence, current_version: 0, archived: false }); }
      s.title = title; s.cadence = cadence; s.current_version++;
      db.versions.push({ id: uid(), set_id: s.id, version: s.current_version, questions: structuredClone(questions) });
      S.save(); return s;
    },
    archiveSet(id) { S.set(id).archived = true; S.save(); },
    createInvite(setIds, label) {
      const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let code = ''; for (let i = 0; i < 8; i++) code += A[Math.floor(Math.random() * A.length)];
      db.invites.push({ id: uid(), code, set_ids: setIds, label, status: 'open', created_at: Date.now() }); S.save(); return code;
    },
    openInvites: () => db.invites.filter(i => i.status === 'open'),
    assign(patientId, setIds) {
      const p = S.sample.find(x => x.id === patientId);
      if (p) p.link.set_ids = setIds; else { const l = db.links[0]; if (l) { l.set_ids = setIds; S.save(); } }
    },
    // One row per patient: the sample patients plus the real user if they accepted an invite.
    roster() {
      const rows = S.sample.map(p => ({ id: p.id, name: p.name, sample: true, link: p.link, responses: p.responses }));
      const l = db.links.find(x => x.practice_id === DEMO);
      if (l) rows.unshift({ id: 'me', name: (db.profile.name || 'You') + ' (you, as a patient)', sample: false, link: l, responses: db.responses });
      return rows.map(r => {
        const vis = P.visibleToClinician(r.link, r.responses, db.sets, db.versions), sets = db.sets.filter(s => r.link.set_ids.includes(s.id));
        return { ...r, visible: vis, last: vis.at(-1)?.ts ?? null, adherence: P.adherence(vis, 7, S.now), flags: r.link.status === 'active' ? sets.flatMap(st => { const v = vis.filter(x => x.set_id === st.id).at(-1); return v ? P.flagsFor(S.ver(v.version_id), v) : []; }) : [], sets };
      });
    },
    // The only way the doctor view reads responses; records the access like the real backend does.
    patientData(id) {
      const r = S.roster().find(x => x.id === id);
      if (r && !r.sample) db.log.push({ id: uid(), ts: Date.now(), who: db.practice.clinician, action: 'viewed your responses' }), S.save();
      return r;
    },
  };
  if (typeof module !== 'undefined') module.exports = S; else root.Store = S;
})(typeof window !== 'undefined' ? window : globalThis);
