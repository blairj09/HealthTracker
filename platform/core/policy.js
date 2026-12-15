// Pure rules shared by the UI and the local (demo) store. The Postgres functions in
// supabase/migrations implement the same sharing rules; test/policy.test.js pins the behaviour.
(function (root) {
  const DAY = 864e5;
  const startOfDay = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  // cadence: {perDay:n} or {perWeek:n}
  function target(cadence) { return cadence?.perWeek ? { n: cadence.perWeek, days: 7 } : { n: cadence?.perDay || 1, days: 1 }; }

  // How many answers a set still needs in its current window.
  function progress(set, responses, now = Date.now()) {
    const t = target(set.cadence);
    const since = t.days === 1 ? startOfDay(now) : startOfDay(now) - 6 * DAY;
    const done = responses.filter(r => r.set_id === set.id && r.ts >= since).length;
    return { done, n: t.n, due: done < t.n, window: t.days === 1 ? 'today' : 'this week' };
  }

  const num = (q, v) => v == null || v === '' ? null : q.type === 'yesno' ? (v ? 1 : 0) : q.type === 'text' ? null
    : q.type === 'choice' ? (typeof v === 'number' ? v : (q.options || []).findIndex(o => o.v === v)) : +v;

  // A question is flagged when the clinician-configured threshold is met (never an automatic diagnosis).
  function isFlagged(q, v) {
    if (q.alertAt == null || v == null) return false;
    const n = num(q, v);
    return n != null && n >= (q.alertAt === true ? 1 : q.alertAt);
  }

  function flagsFor(version, response) {
    return (version?.questions || []).filter(q => isFlagged(q, response.answers[q.id]));
  }

  // Mirror of clinician_patient_data(): what a clinician may see for one care link.
  function visibleToClinician(link, responses, sets, versions) {
    if (!link || link.status !== 'active') return [];
    const setById = new Map(sets.map(s => [s.id, s])), verById = new Map(versions.map(v => [v.id, v]));
    return responses.filter(r => {
      const s = setById.get(r.set_id);
      if (!s) return false;
      return (s.practice_id === link.practice_id && (link.set_ids || []).includes(s.id)) || (!s.practice_id && link.share_private);
    }).map(r => {
      const v = verById.get(r.version_id), answers = { ...r.answers };
      if (!link.share_device) for (const q of v?.questions || []) if (q.source === 'device') delete answers[q.id];
      return { ...r, answers, note: link.share_notes ? r.note ?? null : null };
    }).sort((a, b) => a.ts - b.ts);
  }

  // What a clinician will be able to see, in plain words, for the consent screen.
  function describeSharing(sets, shares) {
    const items = [`Your answers to ${sets.reduce((n, s) => n + s.questions.length, 0)} questions in ${sets.length} check-in${sets.length === 1 ? '' : 's'}`];
    if (shares.notes) items.push('Notes you add to a check-in');
    if (shares.device && sets.some(s => s.questions.some(q => q.source === 'device'))) items.push('Readings from your watch or phone');
    items.push('When you answered');
    return items;
  }

  const points = (version, responses, qid) => {
    const q = (version.questions || []).find(x => x.id === qid);
    return responses.map(r => ({ ts: r.ts, v: q ? num(q, r.answers[qid]) : null })).filter(p => p.v != null);
  };

  // Check-ins answered on N consecutive days ending today or yesterday.
  function streak(responses, now = Date.now()) {
    const days = new Set(responses.map(r => dayKey(r.ts)));
    let t = startOfDay(now), n = 0;
    if (!days.has(dayKey(t))) t -= DAY;
    while (days.has(dayKey(t))) { n++; t -= DAY; }
    return n;
  }

  // Share of the last `days` days with at least one answer, 0-1.
  function adherence(responses, days = 7, now = Date.now()) {
    const since = startOfDay(now) - (days - 1) * DAY, seen = new Set(responses.filter(r => r.ts >= since).map(r => dayKey(r.ts)));
    return seen.size / days;
  }

  // Forgiving number entry: ignore spaces and commas, and read "986" as 98.6 when the question has decimals.
  function parseNumber(q, raw) {
    const t = String(raw ?? '').replace(/[\s,]/g, '');
    if (t === '') return { empty: true };
    if (!/^\d*\.?\d+$/.test(t)) return { bad: true };
    let v = parseFloat(t);
    const dec = q.step && q.step < 1 ? String(q.step).split('.')[1].length : 0;
    if (dec && !t.includes('.') && t.length > dec && q.max != null && v > q.max) v = v / 10 ** dec;
    v = Math.round(v * 10 ** dec) / 10 ** dec;
    const lo = q.normal?.[0] ?? q.min, hi = q.normal?.[1] ?? q.max;
    return { v, unusual: lo != null && v < lo ? 'low' : hi != null && v > hi ? 'high' : null };
  }

  const api = { parseNumber, DAY, startOfDay, dayKey, target, progress, num, isFlagged, flagsFor, visibleToClinician, describeSharing, points, streak, adherence };
  if (typeof module !== 'undefined') module.exports = api; else root.Policy = api;
})(typeof window !== 'undefined' ? window : globalThis);
