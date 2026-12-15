// Patient app + router. The doctor preview lives in pro.js.
const $ = s => document.querySelector(s), root = $('#root'), tabs = $('#tabs');
const S = Store.init(), P = Policy, R = Report, esc = R.esc;
const ic = {
  today: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', trends: '<path d="M4 18l5-6 4 3 7-9"/>', history: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', doctor: '<path d="M12 21s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.6-7 10-7 10z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', chev: '<path d="M9 5l7 7-7 7"/>', tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
const svg = (p, c = '') => `<svg viewBox="0 0 24 24" class="${c}" aria-hidden="true">${p}</svg>`;
const clock = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayLabel = ts => { const d = P.startOfDay(ts), t = P.startOfDay(Date.now()); return d === t ? 'Today' : d === t - P.DAY ? 'Yesterday' : new Date(ts).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }); };
let toastT; function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = esc(msg) + (undo ? '<button id="undo">Undo</button>' : ''); t.classList.add('show');
  if (undo) $('#undo').onclick = () => { undo(); t.classList.remove('show'); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2200);
}
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const secs = qs => Math.max(10, Math.round(qs.length * 4 / 5) * 5);

// ---------------- onboarding ----------------
function viewWelcome() {
  tabs.classList.add('hidden');
  root.innerHTML = `<div class="screen" style="display:flex;flex-direction:column;min-height:100dvh;justify-content:center">
    <div class="check" style="background:var(--ink);color:var(--bg)">${svg(ic.tick)}</div>
    <h1 style="font-size:2.4rem">A few taps a day.<br>A clear picture for your doctor.</h1>
    <p class="sub" style="margin-top:12px">Log how you feel in seconds, watch the trends, and send your doctor a tidy summary before your visit. Your data stays on this phone.</p>
    <label class="f" for="nm">What should we call you?</label><input id="nm" type="text" autocomplete="given-name" placeholder="First name" style="font-size:1.1rem">
    <div style="height:18px"></div><button class="btn" id="go">Start my first check-in</button>
    <p class="hint" style="text-align:center;margin-top:14px">Not medical advice. For emergencies call your local emergency number.</p></div>`;
  const start = () => { S.setProfile({ name: $('#nm').value.trim(), onboarded: true }); const set = S.mySets()[0]; startFlow(set.id); };
  $('#go').onclick = start; $('#nm').onkeydown = e => e.key === 'Enter' && start();
}

// ---------------- today ----------------
function viewToday() {
  const hour = new Date().getHours(), greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening', name = S.profile.name;
  const rs = S.responses(), sets = S.mySets(), streak = P.streak(rs), last = rs.at(-1);
  const rows = sets.map(s => {
    const pr = P.progress(s, rs.filter(r => r.set_id === s.id)), qn = s.version.questions.length;
    return `<button class="item" data-go="${s.id}"><div class="grow"><div class="t">${esc(s.title)}${s.shared ? `<span class="tag">From ${esc(S.practice.clinician)}</span>` : ''}</div>
      <div class="hint">${pr.due ? `${qn} questions · about ${secs(s.version.questions)} seconds${pr.n > 1 ? ` · ${pr.done} of ${pr.n} ${pr.window}` : ''}` : `Done ${pr.window}${pr.n > 1 ? ` · ${pr.done} of ${pr.n}` : ''}. Tap to add another.`}</div></div>
      ${pr.due ? '<span class="btn accent sm">Start</span>' : `<span class="done-dot">${svg(ic.tick)}</span>`}</button>`;
  }).join('');
  const lastLine = last && (() => { const s = S.set(last.set_id), v = S.ver(last.version_id); return v.questions.filter(q => q.type !== 'text' && last.answers[q.id] != null).slice(0, 3).map(q => `${R.label(q)} ${R.fmtAnswer(q, last.answers[q.id])}`).join(' · '); })();
  root.innerHTML = `<div class="screen"><div class="top"><span class="hint">${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
    <button class="icon-btn" id="gear" aria-label="Settings">${svg(ic.gear)}</button></div>
    <h1>${greet}${name ? ', ' + esc(name) : ''}</h1>
    <p class="sub">${streak > 1 ? `${streak} days in a row. ` : ''}How are you today?</p>
    <div class="list">${rows}</div>
    ${last ? `<h2>Last check-in · ${dayLabel(last.ts)}, ${clock(last.ts)}</h2><p>${esc(lastLine)}</p>` : ''}
    <h2>Your doctor</h2>
    <button class="callout" id="tosh">${svg(ic.doctor, 'chev')}<div style="flex:1"><b>${rs.length >= 3 ? 'Send your doctor a summary' : 'Share with your doctor'}</b><span>${rs.length >= 3 ? 'A one-page report of your last few weeks' : 'After a few check-ins you can send a one-page report'}</span></div>${svg(ic.chev, 'chev')}</button></div>`;
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => startFlow(b.dataset.go));
  $('#gear').onclick = () => go('#/settings'); $('#tosh').onclick = () => go('#/doctor');
}

// ---------------- check-in flow ----------------
let flow;
function startFlow(setId) { const set = S.mySets().find(s => s.id === setId); flow = { set, a: {}, i: 0, step: 'q', note: '' }; go('#/checkin'); }
const visibleQs = () => flow.set.version.questions.filter(q => !q.showIf || flow.a[q.showIf.id] === q.showIf.eq);
function viewFlow() {
  if (!flow) return go('#/today');
  tabs.classList.add('hidden');
  const qs = visibleQs(), total = qs.length + 1;
  if (flow.step === 'done') return viewDone();
  const frame = (inner, foot, pct) => { root.innerHTML = `<div class="flow"><div class="top"><button class="icon-btn" id="back" aria-label="Back">${svg(ic.back)}</button><span class="hint">${esc(flow.set.title)}</span><button class="icon-btn" id="x" aria-label="Close">${svg(ic.close)}</button></div>
    <div class="bar"><i style="width:${pct}%"></i></div>${inner}<div class="foot">${foot}</div></div>`;
    $('#x').onclick = () => { flow = null; go('#/today'); };
    $('#back').onclick = () => { if (flow.step === 'review') { flow.step = 'q'; flow.i = qs.length - 1; } else if (flow.i > 0) flow.i--; else { flow = null; return go('#/today'); } viewFlow(); }; };
  if (flow.step === 'review') {
    frame(`<div class="qwrap review" style="justify-content:flex-start;padding-top:26px"><h1 style="font-size:1.75rem">Looks good?</h1><p class="sub">Tap any answer to change it.</p>
      ${qs.map((q, i) => `<button class="rv" data-i="${i}"><span>${esc(R.label(q))}</span><span>${esc(R.fmtAnswer(q, flow.a[q.id]))}</span></button>`).join('')}
      <label class="f" for="note">Anything to add? <span class="hint">optional${flow.set.shared ? ', visible to your care team only if you share notes' : ''}</span></label>
      <textarea id="note" rows="2" placeholder="Sleep, appetite, how the day went…">${esc(flow.note)}</textarea></div>`, `<button class="btn accent" id="save">Save check-in</button>`, 100);
    root.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { flow.i = +b.dataset.i; flow.step = 'q'; flow.edit = true; viewFlow(); });
    $('#note').oninput = e => flow.note = e.target.value;
    $('#save').onclick = () => { S.addResponse(flow.set.id, { ...flow.a }, flow.note); flow.step = 'done'; flow.streak = P.streak(S.responses()); viewFlow(); };
    return;
  }
  const q = qs[flow.i], v = flow.a[q.id], pct = Math.round(flow.i / total * 100) + 4;
  const next = (delay = 0) => setTimeout(() => { const n = visibleQs(); if (flow.edit || flow.i + 1 >= n.length) { flow.step = 'review'; flow.edit = false; } else flow.i++; viewFlow(); }, delay);
  const pick = (val, ms = 230) => { flow.a[q.id] = val; viewFlow.keep = true; frame(body(), foot(), pct); next(ms); };
  let body, foot = () => q.optional ? `<button class="skip" id="skip">Skip</button>` : '';
  const on = (c) => c ? ' on' : '';
  if (q.type === 'scale5') body = () => `<div class="qwrap"><h1 class="q">${esc(q.prompt)}</h1>${q.help ? `<p class="qhelp">${esc(q.help)}</p>` : '<div style="height:20px"></div>'}<div class="faces">${[1, 2, 3, 4, 5].map(n => `<button data-v="${n}" class="${on(v === n)}" aria-label="${esc(q.labels?.[n - 1] || n)}">${q.emoji ? Library.faces[n - 1] : n}<small>${esc(q.labels?.[n - 1] || '')}</small></button>`).join('')}</div></div>`;
  else if (q.type === 'scale10') body = () => `<div class="qwrap"><h1 class="q">${esc(q.prompt)}</h1><p class="qhelp">${esc(q.help || '0 is none, 10 is the worst you can imagine.')}</p><div class="nums">${Array.from({ length: 11 }, (_, n) => `<button data-v="${n}" class="${on(v === n)}">${n}</button>`).join('')}</div><div class="ends"><span>${esc(q.lowLabel || 'None')}</span><span>${esc(q.highLabel || 'Worst')}</span></div></div>`;
  else if (q.type === 'yesno') body = () => `<div class="qwrap"><h1 class="q">${esc(q.prompt)}</h1>${q.help ? `<p class="qhelp">${esc(q.help)}</p>` : '<div style="height:20px"></div>'}<div class="big2"><button data-v="0" class="${on(v === false)}">No</button><button data-v="1" class="bad${on(v === true)}">Yes</button></div></div>`;
  else if (q.type === 'choice') body = () => `<div class="qwrap"><h1 class="q">${esc(q.prompt)}</h1><div style="height:18px"></div><div class="opts">${q.options.map((o, i) => `<button data-v="${i}" class="${on(v === o.v)}">${esc(o.label)}</button>`).join('')}</div></div>`;
  else if (q.type === 'number') { body = () => `<div class="qwrap"><h1 class="q">${esc(q.prompt)}</h1><p class="qhelp">${q.source === 'device' ? 'Type it in from your watch or thermometer.' : esc(q.help || '')}</p><div class="numin"><input id="num" type="number" inputmode="decimal" min="${q.min ?? ''}" max="${q.max ?? ''}" step="${q.step ?? 1}" value="${v ?? ''}"><span>${esc(q.unit || '')}</span></div></div>`; foot = () => `<button class="btn" id="nx" ${v == null ? 'disabled' : ''}>Next</button>${q.optional ? '<button class="skip" id="skip">Skip</button>' : ''}`; }
  else body = () => `<div class="qwrap"><h1 class="q">${esc(q.prompt)}</h1><textarea id="txt" rows="3" style="margin-top:16px">${esc(v || '')}</textarea></div>`, foot = () => `<button class="btn" id="nx">Next</button>`;
  frame(body(), foot(), pct);
  root.querySelectorAll('[data-v]').forEach(b => b.onclick = () => pick(q.type === 'yesno' ? b.dataset.v === '1' : q.type === 'choice' ? q.options[+b.dataset.v].v : +b.dataset.v));
  const inp = $('#num'); if (inp) { inp.focus(); inp.oninput = () => { flow.a[q.id] = inp.value === '' ? undefined : +inp.value; $('#nx').disabled = inp.value === ''; }; inp.onkeydown = e => e.key === 'Enter' && inp.value !== '' && next(); }
  if ($('#txt')) $('#txt').oninput = e => flow.a[q.id] = e.target.value;
  if ($('#nx')) $('#nx').onclick = () => next();
  if ($('#skip')) $('#skip').onclick = () => { delete flow.a[q.id]; next(); };
}
function viewDone() {
  const sets = S.mySets(), link = S.links.find(l => l.status === 'active'), shared = flow.set.shared;
  root.innerHTML = `<div class="flow"><div class="qwrap" style="justify-content:center"><div class="check">${svg(ic.tick)}</div><h1 class="q">All set.</h1>
    <p class="qhelp" style="margin-bottom:6px">${flow.streak > 1 ? `${flow.streak} days in a row. ` : ''}${shared ? `Shared with ${esc(S.practice.clinician)}'s team${link && !link.share_notes ? ' (your note stays private)' : ''}.` : 'Saved on this phone.'}</p>
    ${S.responses().length === 3 ? '<p class="hint">You now have enough to send your doctor a summary. Find it under Doctor.</p>' : ''}</div>
    <div class="foot"><button class="btn" id="fin">Done</button></div></div>`;
  $('#fin').onclick = () => { flow = null; go('#/today'); };
  setTimeout(() => { if (flow?.step === 'done' && location.hash === '#/checkin') { flow = null; go('#/today'); } }, 6000);
}

// ---------------- trends ----------------
const tr = { days: 14, setId: null, q: null };
function viewTrends() {
  const sets = S.mySets(), rs = S.responses(); if (!tr.setId || !sets.find(s => s.id === tr.setId)) tr.setId = sets[0].id;
  const s = sets.find(x => x.id === tr.setId), mine = rs.filter(r => r.set_id === s.id);
  const data = R.collect({ sets: [s], responses: mine, days: tr.days });
  root.innerHTML = `<div class="screen"><h1>Trends</h1><p class="sub">${data.count ? `${data.count} check-in${data.count === 1 ? '' : 's'} in this period` : 'Nothing here yet'}</p>
    ${sets.length > 1 ? `<div class="chips">${sets.map(x => `<button class="chip${x.id === s.id ? ' on' : ''}" data-set="${x.id}">${esc(x.title)}</button>`).join('')}</div>` : ''}
    <div class="seg">${[7, 14, 30, 90].map(d => `<button data-d="${d}" class="${tr.days === d ? 'on' : ''}">${d} days</button>`).join('')}</div>
    <div class="tiles"><div class="tile"><div class="n">${P.streak(rs)}</div><div class="l">day streak</div></div><div class="tile"><div class="n">${Math.round(P.adherence(mine, Math.min(tr.days, 30)) * 100)}%</div><div class="l">days logged</div></div><div class="tile"><div class="n">${data.blocks[0]?.qs.reduce((n, x) => n + x.flagged, 0) || 0}</div><div class="l">high readings</div></div></div>
    ${data.blocks[0]?.qs.map(x => `<div style="padding:22px 0 4px;border-bottom:1px solid var(--line)"><div class="qhead"><b>${esc(R.label(x.q))}</b><span>avg ${x.avg} · latest ${esc(R.fmtAnswer(x.q, x.latest))}</span></div>${R.chartFor(x, tr.days, Date.now())}</div>`).join('') || `<p class="hint" style="margin-top:28px">Your charts appear after your first check-in.</p>`}</div>`;
  root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { tr.days = +b.dataset.d; viewTrends(); });
  root.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { tr.setId = b.dataset.set; viewTrends(); });
}

// ---------------- history ----------------
function viewHistory() {
  const rs = [...S.responses()].reverse(); let last = '';
  root.innerHTML = `<div class="screen"><h1>History</h1><p class="sub">${rs.length} check-in${rs.length === 1 ? '' : 's'}</p>${rs.map(r => {
    const set = S.set(r.set_id), v = S.ver(r.version_id), head = dayLabel(r.ts), h = head !== last ? `<h2>${head}</h2>` : ''; last = head;
    return `${h}<div class="card" data-id="${r.id}"><div class="qhead"><b>${esc(set.title)}</b><span>${clock(r.ts)} <button class="icon-btn" data-del="${r.id}" aria-label="Delete" style="width:28px;height:28px;display:inline-grid;vertical-align:middle;margin:0 0 0 6px">${svg(ic.close)}</button></span></div>
      ${v.questions.filter(q => r.answers[q.id] != null).map(q => `<span class="pill${P.isFlagged(q, r.answers[q.id]) ? ' warn' : ''}">${esc(R.label(q))} ${esc(R.fmtAnswer(q, r.answers[q.id]))}</span>`).join('')}${r.note ? `<p class="hint" style="margin:8px 0 0">${esc(r.note)}</p>` : ''}</div>`;
  }).join('') || '<p class="hint">Your check-ins will show up here.</p>'}</div>`;
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const r = S.responses().find(x => x.id === b.dataset.del); S.deleteResponse(r.id); viewHistory(); toast('Deleted', () => { S.addResponse(r.set_id, r.answers, r.note, r.ts); viewHistory(); }); });
}

// ---------------- doctor tab ----------------
function viewDoctor() {
  const links = S.links, n = S.responses().length;
  root.innerHTML = `<div class="screen"><h1>Doctor</h1><p class="sub">Share what you choose, when you choose.</p>
    <button class="callout" id="sum" style="margin-bottom:10px">${svg(ic.doctor, 'chev')}<div style="flex:1"><b>Visit summary</b><span>${n ? 'A one-page report to print, save or send' : 'Available after your first check-in'}</span></div>${svg(ic.chev, 'chev')}</button>
    <h2>Connect to your care team</h2><p class="hint">Has your doctor given you a code? Enter it to receive their questions. They only see what you agree to.</p>
    <div style="display:flex;gap:10px"><input id="code" type="text" placeholder="Enter code" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;letter-spacing:.1em"><button class="btn sm" id="join" style="min-height:50px">Connect</button></div>
    ${links.map(l => `<div class="card" style="margin-top:14px"><div class="qhead"><b>${esc(S.practice.name)}</b><span><span class="tag ${l.status === 'active' ? '' : 'mute'}">${l.status === 'active' ? 'Sharing' : 'Paused'}</span></span></div>
      <p class="hint">${esc(S.practice.clinician)} asks you ${l.set_ids.length} check-in${l.set_ids.length === 1 ? '' : 's'}: ${l.set_ids.map(id => esc(S.set(id).title)).join(', ')}.</p>
      <button class="switch" data-k="share_notes" role="switch" aria-checked="${l.share_notes}"><span>Share my notes</span><span class="sw"></span></button>
      <button class="switch" data-k="share_device" role="switch" aria-checked="${l.share_device}"><span>Share watch and thermometer readings</span><span class="sw"></span></button>
      <button class="switch" data-k="share_private" role="switch" aria-checked="${l.share_private}"><span>Also share my personal check-ins</span><span class="sw"></span></button>
      <div class="row2" style="margin-top:10px"><button class="btn soft sm" data-pause="${l.id}">${l.status === 'active' ? 'Pause sharing' : 'Resume sharing'}</button><button class="btn line sm warn" data-stop="${l.id}">Stop for good</button></div></div>`).join('')}
    ${S.log.length ? `<h2>Who looked at your data</h2><div class="list">${S.log.slice(-5).reverse().map(e => `<div class="item"><div class="grow">${esc(e.who)} ${esc(e.action)}<div class="hint">${dayLabel(e.ts)}, ${clock(e.ts)}</div></div></div>`).join('')}</div>` : ''}
    <h2>For doctors</h2><button class="item" id="pro" style="border-top:1px solid var(--line)"><div class="grow"><div class="t">Preview the doctor's view</div><div class="hint">Sample patients. See how a care team sets questions and reads results.</div></div>${svg(ic.chev, 'chev')}</button></div>`;
  $('#sum').onclick = () => go('#/share'); $('#pro').onclick = () => go('#/pro');
  const join = () => { const c = $('#code').value; try { S.previewInvite(c); go('#/connect/' + c.toUpperCase().replace(/[^A-Z0-9]/g, '')); } catch (e) { toast(e.message); } };
  $('#join').onclick = join; $('#code').onkeydown = e => e.key === 'Enter' && join();
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { S.updateLink(links[0].id, { [b.dataset.k]: !links[0][b.dataset.k] }); viewDoctor(); });
  root.querySelectorAll('[data-pause]').forEach(b => b.onclick = () => { const l = links[0]; S.updateLink(l.id, { status: l.status === 'active' ? 'paused' : 'active' }); viewDoctor(); toast(l.status === 'active' ? 'Sharing resumed' : 'Sharing paused. Your care team can no longer see new answers.'); });
  root.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => { S.links.splice(0, S.links.length); S.save(); viewDoctor(); toast('Disconnected'); });
}
function viewConnect(code) {
  let pv; try { pv = S.previewInvite(code); } catch (e) { toast(e.message); return go('#/doctor'); }
  tabs.classList.add('hidden');
  const sh = { notes: true, device: true, private: false }, qn = pv.sets.reduce((n, s) => n + s.questions.length, 0);
  const draw = () => {
    root.innerHTML = `<div class="screen"><div class="top"><button class="icon-btn" id="back" aria-label="Back">${svg(ic.back)}</button><span></span><span></span></div>
    <h1>${esc(pv.clinician)} would like to follow along</h1><p class="sub">${esc(pv.practice)} is asking you ${qn} questions, about ${secs(pv.sets.flatMap(s => s.questions))} seconds a day.</p>
    ${pv.sets.map(s => `<div class="card"><b>${esc(s.title)}</b><p class="hint" style="margin:4px 0 0">${s.cadence.perWeek ? 'Weekly' : s.cadence.perDay > 1 ? s.cadence.perDay + ' times a day' : 'Daily'}: ${s.questions.map(q => esc(R.label(q))).join(', ')}</p></div>`).join('')}
    <h2>What they will see</h2>${P.describeSharing(pv.sets, sh).map(t => `<p style="margin:0 0 6px">• ${esc(t)}</p>`).join('')}<p class="hint" style="margin-top:8px">They will not see your personal check-ins unless you turn that on. Pause or stop any time.</p>
    <h2>Your choices</h2><button class="switch" data-k="notes" role="switch" aria-checked="${sh.notes}"><span>Share my notes</span><span class="sw"></span></button><button class="switch" data-k="device" role="switch" aria-checked="${sh.device}"><span>Share watch and thermometer readings</span><span class="sw"></span></button><button class="switch" data-k="private" role="switch" aria-checked="${sh.private}"><span>Also share my personal check-ins</span><span class="sw"></span></button>
    <div class="stack" style="margin-top:22px"><button class="btn accent" id="ok">Accept and connect</button><button class="btn line" id="no">Not now</button></div></div>`;
    $('#back').onclick = $('#no').onclick = () => go('#/doctor');
    root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { sh[b.dataset.k] = !sh[b.dataset.k]; draw(); });
    $('#ok').onclick = () => { S.acceptInvite(code, sh); toast('Connected. New questions are on your Today screen.'); go('#/today'); };
  }; draw();
}

// ---------------- share / visit summary ----------------
const sh = { days: 30 };
function viewShare() {
  const sets = S.mySets().filter(s => !s.shared || true), rs = S.responses(), name = S.profile.name;
  const data = R.collect({ sets, responses: rs, days: sh.days }), opt = { name, title: 'Health summary' };
  root.innerHTML = `<div class="screen"><div class="top noprint"><button class="icon-btn" id="back" aria-label="Back">${svg(ic.back)}</button><span class="hint">Visit summary</span><span></span></div>
    <div class="noprint"><h1>Ready for your visit</h1><p class="sub">One page, built from your own check-ins. Review it, then send it your way.</p>
    <div class="seg" style="margin-bottom:16px">${[14, 30, 90].map(d => `<button data-d="${d}" class="${sh.days === d ? 'on' : ''}">${d === 90 ? '3 months' : d + ' days'}</button>`).join('')}</div></div>
    ${R.html(data, opt)}
    <div class="stack noprint" style="margin-top:18px"><button class="btn accent" id="share" ${data.count ? '' : 'disabled'}>Send or save…</button><div class="row2"><button class="btn soft" id="print" ${data.count ? '' : 'disabled'}>Print / PDF</button><button class="btn soft" id="copy" ${data.count ? '' : 'disabled'}>Copy text</button></div><button class="btn line" id="csv" ${data.count ? '' : 'disabled'}>Download spreadsheet (CSV)</button></div></div>`;
  $('#back').onclick = () => history.length > 1 ? history.back() : go('#/doctor');
  root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { sh.days = +b.dataset.d; viewShare(); });
  const text = R.text(data, opt), csv = R.csv(sets, rs.filter(r => r.ts >= data.from));
  $('#print').onclick = () => window.print();
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a message or your patient portal.'); } catch { toast('Copy is not available here'); } };
  $('#csv').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'check-ins.csv'; a.click(); };
  $('#share').onclick = async () => {
    const file = new File([csv], 'check-ins.csv', { type: 'text/csv' });
    try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'Health summary', text, files: [file] }); else if (navigator.share) await navigator.share({ title: 'Health summary', text }); else { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } } catch {}
  };
}

// ---------------- settings ----------------
function viewSettings() {
  const st = S.settings;
  root.innerHTML = `<div class="screen"><div class="top"><button class="icon-btn" id="back" aria-label="Back">${svg(ic.back)}</button><span class="hint">Settings</span><span></span></div><h1>Settings</h1>
    <label class="f" for="nm">Your name</label><input id="nm" type="text" value="${esc(S.profile.name)}">
    <h2>Reminders</h2><div class="card"><button class="switch" id="rem" role="switch" aria-checked="${st.remind}" style="padding-top:0"><span>Gentle check-in reminders<br><span class="hint">Spread through the day. Most reliable when the app is installed to your home screen.</span></span><span class="sw"></span></button>
    <label class="f">Times per day</label><select id="per">${[1, 2, 3, 4, 5].map(n => `<option ${n === st.perDay ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <div class="row2"><div><label class="f">From</label><input id="from" type="time" value="${st.from}"></div><div><label class="f">Until</label><input id="to" type="time" value="${st.to}"></div></div></div>
    <h2>Your data</h2><p class="hint">Stored only on this device. Export it any time from the Doctor tab.</p><button class="btn line warn" id="wipe">Delete all my data</button>
    <p class="hint" style="margin-top:22px;text-align:center">Working title "Tend" · v0.1 preview</p></div>`;
  $('#back').onclick = () => go('#/today'); $('#nm').onchange = e => S.setProfile({ name: e.target.value.trim() });
  $('#rem').onclick = async () => { if (!st.remind && 'Notification' in window && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked in your browser'); S.setSettings({ remind: !st.remind }); schedule(); viewSettings(); };
  $('#per').onchange = e => { S.setSettings({ perDay: +e.target.value }); schedule(); }; $('#from').onchange = e => { S.setSettings({ from: e.target.value }); schedule(); }; $('#to').onchange = e => { S.setSettings({ to: e.target.value }); schedule(); };
  $('#wipe').onclick = () => { if (confirm('Delete every check-in and disconnect from your care team? This cannot be undone.')) { S.reset(); go('#/today'); } };
}
// reminders: best-effort timers while the app is open (see README)
let timers = [];
function schedule() {
  timers.forEach(clearTimeout); timers = []; const st = S.settings; if (!st.remind) return;
  const [fh, fm] = st.from.split(':').map(Number), [th, tm] = st.to.split(':').map(Number), a = P.startOfDay(Date.now()) + (fh * 60 + fm) * 6e4, b = P.startOfDay(Date.now()) + (th * 60 + tm) * 6e4, seg = (b - a) / st.perDay;
  for (let i = 0; i < st.perDay; i++) { const t = a + seg * (i + .5), d = t - Date.now(); if (d > 0 && b > a) timers.push(setTimeout(async () => { const reg = await navigator.serviceWorker?.ready; if (reg && Notification.permission === 'granted') reg.showNotification('Time for a quick check-in', { body: 'Takes about 15 seconds.', icon: 'icons/icon-192.png', tag: 'checkin' }); }, d)); }
}

// ---------------- router ----------------
const TABS = [['today', 'Today', ic.today], ['trends', 'Trends', ic.trends], ['history', 'History', ic.history], ['doctor', 'Doctor', ic.doctor]];
function route() {
  const [, name = 'today', arg] = location.hash.split('/');
  window.scrollTo(0, 0);
  if (name === 'pro') { tabs.classList.add('hidden'); return Pro.render(S, arg, root, { go, toast }); }
  if (!S.profile.onboarded) return viewWelcome();
  const views = { today: viewToday, trends: viewTrends, history: viewHistory, doctor: viewDoctor, share: viewShare, settings: viewSettings, checkin: viewFlow, connect: () => viewConnect(arg) };
  const fullscreen = ['checkin', 'connect', 'share', 'settings'].includes(name);
  tabs.classList.toggle('hidden', fullscreen);
  tabs.innerHTML = TABS.map(([k, l, p]) => `<a href="#/${k}" class="${k === name || (k === 'doctor' && name === 'share') ? 'on' : ''}">${svg(p)}${l}</a>`).join('');
  (views[name] || viewToday)();
}
addEventListener('hashchange', route);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
route(); schedule();
