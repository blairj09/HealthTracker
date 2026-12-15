// Turns responses into per-question stats, an HTML visit summary, plain text and CSV.
(function (root) {
  const P = root.Policy || require('./policy.js'), C = root.Charts || require('./charts.js');
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const scaleOf = q => q.type === 'scale10' ? [0, 10, [0, 5, 10]] : q.type === 'scale5' ? [1, 5, [1, 3, 5]] : q.type === 'yesno' ? [0, 1, [0, 1]] : q.type === 'choice' ? [0, Math.max((q.options || []).length - 1, 1), null] : [null, null, null];
  const round = n => Math.round(n * 10) / 10;

  function fmtAnswer(q, v) {
    if (v == null || v === '') return '—';
    if (q.type === 'yesno') return v ? 'Yes' : 'No';
    if (q.type === 'choice') return (q.options || []).find(o => o.v === v)?.label ?? v;
    if (q.type === 'number') return v + (q.unit ? ' ' + q.unit : '');
    if (q.type === 'scale5') return `${v} of 5`;
    if (q.type === 'scale10') return `${v} of 10`;
    return String(v);
  }

  // sets: [{id,title,version}], responses already filtered to what may be shown
  function collect({ sets, responses, days, now = Date.now() }) {
    const from = P.startOfDay(now) - (days - 1) * P.DAY, inRange = responses.filter(r => r.ts >= from).sort((a, b) => a.ts - b.ts);
    const blocks = sets.map(s => {
      const rs = inRange.filter(r => r.set_id === s.id);
      const qs = s.version.questions.filter(q => q.type !== 'text').map(q => {
        const pts = P.points(s.version, rs, q.id), vs = pts.map(p => p.v);
        return { q, pts, n: vs.length, avg: vs.length ? round(vs.reduce((a, b) => a + b, 0) / vs.length) : null, min: vs.length ? Math.min(...vs) : null, max: vs.length ? Math.max(...vs) : null,
          latest: rs.length ? [...rs].reverse().map(r => r.answers[q.id]).find(v => v != null) : null, flagged: rs.filter(r => P.isFlagged(q, r.answers[q.id])).length };
      }).filter(x => x.n);
      return { set: s, qs, count: rs.length };
    }).filter(b => b.count);
    const notes = inRange.filter(r => r.note).map(r => ({ ts: r.ts, text: r.note })).sort((a, b) => b.ts - a.ts);
    return { blocks, notes, count: inRange.length, from, days };
  }

  const fdate = ts => new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const chartFor = (x, days, now) => { const [min, max, ticks] = scaleOf(x.q); return C.lineChart(x.pts, { days, now, min, max, ticks, alertAt: x.q.alertAt === true ? 1 : x.q.alertAt, h: 170, label: x.q.prompt }); };
  const label = q => q.short || q.prompt.replace(/\?$/, '');

  function html(data, { name, now = Date.now(), title = 'Health summary' }) {
    const { blocks, notes, count, from, days } = data;
    if (!count) return `<div class="report"><h3>${esc(title)}</h3><div class="meta">No check-ins in the last ${days} days.</div></div>`;
    return `<div class="report"><div class="brandline"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M9 31L32 10l23 21v21a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5Z" fill="#1E5A4A" stroke="#1E5A4A" stroke-width="4" stroke-linejoin="round"/><path d="M21 38l8 8 15-17" fill="none" stroke="#FBF6EE" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>HowNow Care</div><h3>${esc(title)}${name ? ' · ' + esc(name) : ''}</h3>
      <div class="meta">${fdate(from)} – ${fdate(now)} · ${count} check-in${count === 1 ? '' : 's'}, recorded by the patient</div>
      ${blocks.map(b => `<h4 style="margin:14px 0 0">${esc(b.set.title)}</h4>${b.qs.map(x => `<div class="qb"><b>${esc(x.q.prompt)}</b>
        <div class="nums2"><span>Average ${x.avg}</span><span>Range ${x.min}–${x.max}</span><span>Latest ${esc(fmtAnswer(x.q, x.latest))}</span>${x.flagged ? `<span style="color:#9C2B2B;font-weight:700">Above alert level ${x.flagged} time${x.flagged === 1 ? '' : 's'}</span>` : ''}</div>${chartFor(x, days, now)}</div>`).join('')}`).join('')}
      ${notes.length ? `<h4 style="margin:14px 0 4px">Notes</h4><div class="notes">${notes.slice(0, 12).map(n => `<div><b>${fdate(n.ts)}</b> · ${esc(n.text)}</div>`).join('')}</div>` : ''}
      <div class="foot2">Self-reported by the patient, not a clinical measurement. The dashed line marks the alert level set by the care team, if any.</div></div>`;
  }

  function text(data, { name, now = Date.now(), title = 'Health summary' }) {
    const L = [`${title}${name ? ' - ' + name : ''}`, `${fdate(data.from)} to ${fdate(now)}, ${data.count} check-ins (self-reported)`, ''];
    for (const b of data.blocks) { L.push(b.set.title); for (const x of b.qs) L.push(`- ${x.q.prompt} avg ${x.avg}, range ${x.min}-${x.max}, latest ${fmtAnswer(x.q, x.latest)}${x.flagged ? `, high ${x.flagged}x` : ''}`); L.push(''); }
    if (data.notes.length) { L.push('Notes'); data.notes.slice(0, 10).forEach(n => L.push(`- ${fdate(n.ts)}: ${n.text}`)); }
    return L.join('\n');
  }

  function csv(sets, responses) {
    const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"', rows = [['date', 'check_in', 'question', 'answer', 'note'].join(',')];
    for (const r of responses) {
      const s = sets.find(x => x.id === r.set_id); if (!s) continue;
      for (const qu of s.version.questions) if (r.answers[qu.id] != null) rows.push([new Date(r.ts).toISOString(), q(s.title), q(qu.prompt), q(fmtAnswer(qu, r.answers[qu.id])), q(r.note)].join(','));
    }
    return rows.join('\n');
  }
  const api = { collect, html, text, csv, fmtAnswer, scaleOf, chartFor, label, esc };
  if (typeof module !== 'undefined') module.exports = api; else root.Report = api;
})(typeof window !== 'undefined' ? window : globalThis);
