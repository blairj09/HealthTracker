// Reads check-ins exported from the original HealthTracker app, so nothing is lost when moving to HowNow.
// Two layouts are accepted: the app's own CSV ("Export CSV" / "Share CSV") and a CSV downloaded from its Google Sheet.
(function (root) {
  // Small RFC 4180 reader: quoted fields may hold commas, quotes ("") and line breaks.
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    text = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  }
  const num = v => { const n = parseFloat(String(v ?? '').trim()); return Number.isFinite(n) ? n : null; };
  const yes = v => /^(1|yes|true|on)$/i.test(String(v ?? '').trim());

  // Returns { entries, skipped }. Each entry: { ts, fatigue 1-5, fever, temp, hr, onMeds, note }.
  function parseLegacy(text) {
    const rows = parseCSV(text), head = (rows.shift() || []).map(h => h.trim().toLowerCase());
    const at = (...names) => head.findIndex(h => names.some(n => h.startsWith(n)));
    const iTs = at('timestamp'), iDate = at('date'), iTime = at('time'), iFat = at('fatigue'), iFev = at('fever'), iTemp = at('temp'),
      iMeds = at('on_meds', 'on meds'), iHr = at('hr_bpm', 'heart rate'), iNote = at('note');
    if (iFat < 0 || (iTs < 0 && iDate < 0)) throw new Error('That file is not a HealthTracker export.');
    const entries = []; let skipped = 0;
    for (const r of rows) {
      const ts = iTs >= 0 ? Date.parse(r[iTs]) : Date.parse(`${r[iDate]}T${(r[iTime] || '12:00').trim()}:00`), fatigue = num(r[iFat]);
      if (!Number.isFinite(ts) || !fatigue || fatigue < 1 || fatigue > 5) { skipped++; continue; }
      entries.push({ ts, fatigue: Math.round(fatigue), fever: iFev >= 0 && yes(r[iFev]), temp: iTemp >= 0 ? num(r[iTemp]) : null,
        hr: iHr >= 0 ? num(r[iHr]) : null, onMeds: iMeds >= 0 ? yes(r[iMeds]) : true, note: iNote >= 0 ? (r[iNote] || '').trim() : '' });
    }
    return { entries, skipped };
  }
  const api = { parseCSV, parseLegacy };
  if (typeof module !== 'undefined') module.exports = api; else root.Legacy = api;
})(typeof window !== 'undefined' ? window : globalThis);
