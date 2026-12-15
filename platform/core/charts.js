// Small dependency-free SVG charts. Colors come from CSS variables so light/dark and print work.
(function (root) {
  const DAY = 864e5, sod = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const nice = (lo, hi) => { const pad = Math.max((hi - lo) * .15, 1); return [Math.floor(lo - pad), Math.ceil(hi + pad)]; };

  // points: [{ts, v}], opts: {days, now, min, max, alertAt, unit, h, flat}
  function lineChart(points, o = {}) {
    const now = o.now ?? Date.now(), days = o.days ?? 14, W = 340, H = o.h ?? 190, L = 40, R = 10, T = 12, B = 30;
    const to = sod(now) + DAY, from = to - days * DAY, pts = points.filter(p => p.ts >= from && p.ts < to);
    let lo = o.min, hi = o.max;
    if (lo == null || hi == null) { const vs = pts.map(p => p.v); [lo, hi] = vs.length ? nice(Math.min(...vs, o.alertAt ?? Infinity), Math.max(...vs, o.alertAt ?? -Infinity)) : [0, 10]; }
    const x = ts => L + (ts - from) / (to - from) * (W - L - R), y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let s = '';
    const ticks = o.ticks ?? [lo, (lo + hi) / 2, hi].map(v => Math.round(v * 10) / 10);
    for (const t of ticks) s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 6}" text-anchor="end">${t}</text>`;
    if (o.alertAt != null && o.alertAt >= lo && o.alertAt <= hi) s += `<line x1="${L}" x2="${W - R}" y1="${y(o.alertAt)}" y2="${y(o.alertAt)}" class="alertline"/>`;
    const step = days <= 7 ? 2 : days <= 14 ? 5 : days <= 30 ? 10 : 30;
    for (let t = from, i = 0; t < to; t += DAY, i++) if (i % step === 0) { const d = new Date(t + DAY / 2); s += `<text x="${x(t + DAY / 2)}" y="${H - 6}" text-anchor="middle">${d.getMonth() + 1}/${d.getDate()}</text>`; }
    // daily average so several check-ins a day don't zigzag
    const byDay = new Map(); for (const p of pts) { const k = sod(p.ts), a = byDay.get(k) || { n: 0, s: 0 }; a.n++; a.s += p.v; byDay.set(k, a); }
    const d = [...byDay].sort((a, b) => a[0] - b[0]).map(([k, a]) => [x(k + DAY / 2), y(a.s / a.n), a.s / a.n]);
    if (d.length > 1) s += `<polyline class="line" points="${d.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`;
    for (const [px, py, v] of d) s += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${o.alertAt != null && v >= o.alertAt ? 6 : days > 30 ? 3 : 4}" class="${o.alertAt != null && v >= o.alertAt ? 'dot alert' : 'dot'}"/>`;
    if (!d.length) s += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">No answers yet</text>`;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label || 'Chart'}">${s}</svg>`;
  }

  function spark(points, o = {}) {
    const W = 84, H = 26, now = o.now ?? Date.now(), days = o.days ?? 14, to = sod(now) + DAY, from = to - days * DAY, pts = points.filter(p => p.ts >= from);
    if (pts.length < 2) return `<svg class="spark" viewBox="0 0 ${W} ${H}"></svg>`;
    const lo = o.min ?? Math.min(...pts.map(p => p.v)), hi = o.max ?? Math.max(...pts.map(p => p.v), lo + 1);
    const d = pts.map(p => `${((p.ts - from) / (to - from) * W).toFixed(1)},${(H - 3 - (p.v - lo) / (hi - lo) * (H - 6)).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline class="line" points="${d}"/></svg>`;
  }
  const api = { lineChart, spark };
  if (typeof module !== 'undefined') module.exports = api; else root.Charts = api;
})(typeof window !== 'undefined' ? window : globalThis);
