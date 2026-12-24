// HowNow Care patient app + router. The doctor preview lives in pro.js.
const $ = s => document.querySelector(s), root = $('#root'), tabs = $('#tabs');
const S = Store.init(), P = Policy, R = Report, esc = R.esc;
const ic = {
  today: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', trends: '<path d="M4 18l5-6 4 3 7-9"/>', history: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>', doctor: '<path d="M12 21s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 11c0 5.6-7 10-7 10z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', chev: '<path d="M9 5l7 7-7 7"/>', tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  warn: '<path d="M12 3l10 17H2z"/><path d="M12 10v5M12 17.5v.5"/>', ok: '<circle cx="12" cy="12" r="9.5"/><path d="M7.5 12.5l3 3 6-7"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
};
const svg = (p, c = '') => `<svg viewBox="0 0 24 24" class="${c}" aria-hidden="true">${p}</svg>`;
const MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M9 31L32 10l23 21v21a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5Z" fill="#1E5A4A" stroke="#1E5A4A" stroke-width="4" stroke-linejoin="round"/><path d="M21 38l8 8 15-17" fill="none" stroke="#FBF6EE" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const msg = (kind, text, extra = '') => `<div class="msg ${kind}" role="${kind === 'alert' ? 'alert' : 'status'}">${svg(kind === 'ok' ? ic.ok : ic.warn)}<div>${text}${extra}</div></div>`;
const clock = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayLabel = ts => { const d = P.startOfDay(ts), t = P.startOfDay(Date.now()); return d === t ? 'Today' : d === t - P.DAY ? 'Yesterday' : new Date(ts).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }); };
const applySize = () => document.documentElement.dataset.size = S.settings.size || 'standard';
applySize();

// A message stays until closed. Undo messages last 10 seconds, as the design system says.
let toastT, keepToast = false; function toast(text, undo) {
  keepToast = true;
  const t = $('#toast'); t.innerHTML = `<span>${esc(text)}</span><button id="tbtn">${undo ? 'Undo' : 'Close'}</button>`; t.classList.add('show'); clearTimeout(toastT);
  $('#tbtn').onclick = () => { t.classList.remove('show'); if (undo) undo(); };
  if (undo) toastT = setTimeout(() => t.classList.remove('show'), 10000);
}
const go = h => { if (location.hash === h) route(); else location.hash = h; };
const secs = qs => Math.max(10, Math.round(qs.length * 5 / 5) * 5);
const back = (id = 'back', label = 'Back') => `<button class="icon-btn" id="${id}" aria-label="${label}">${svg(ic.back)}</button>`;
const sw = (k, on, label, sub = '') => `<button class="switch" data-k="${k}" role="switch" aria-checked="${on}"><span>${label}${sub ? `<br><span class="hint">${sub}</span>` : ''}</span><span class="sw" aria-hidden="true"></span></button>`;

// ---------------- welcome ----------------
function viewWelcome() {
  tabs.classList.add('hidden');
  root.innerHTML = `<div class="screen" style="display:flex;flex-direction:column;min-height:100dvh;justify-content:center;padding-bottom:var(--s6)">
    <img class="lockup big" src="icons/hownow-care-lockup.svg" alt="HowNow Care">
    <h1>How are you, now?</h1>
    <p class="sub">HowNow Care is a calm way to check in each day, see how you are doing over time, and share a clear summary with your doctor. Your answers stay on this phone.</p>
    <label class="f" for="nm" style="margin-top:0">What should we call you? <span class="hint">(optional)</span></label><input id="nm" type="text" autocomplete="given-name" enterkeyhint="go">
    <div style="height:var(--s5)"></div><button class="btn" id="go">Start my first check-in</button>
    <p class="hint" style="margin-top:var(--s5)">HowNow Care tracks and shares. It does not give medical advice. In an emergency, call your local emergency number.</p></div>`;
  const start = () => { S.setProfile({ name: $('#nm').value.trim(), onboarded: true }); startFlow(S.mySets()[0].id); };
  $('#go').onclick = start; $('#nm').onkeydown = e => e.key === 'Enter' && start();
}

// ---------------- today ----------------
function viewToday() {
  const hour = new Date().getHours(), greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening', name = S.profile.name;
  const rs = S.responses(), sets = S.mySets(), last = rs.at(-1);
  const rows = sets.map(s => {
    const pr = P.progress(s, rs.filter(r => r.set_id === s.id)), qn = s.version.questions.length;
    return `<button class="item" data-go="${s.id}"><div class="grow"><div class="t">${esc(s.title)}${s.shared ? ` <span class="tag">From ${esc(S.practice.clinician)}</span>` : ''}</div>
      <div class="hint">${pr.due ? `${qn} questions, about ${secs(s.version.questions)} seconds${pr.n > 1 ? `. ${pr.done} of ${pr.n} ${pr.window}.` : ''}` : `Done ${pr.window}${pr.n > 1 ? `. ${pr.done} of ${pr.n}.` : '.'} You can add another.`}</div></div>
      ${pr.due ? '<span class="btn sm">Start</span>' : `<span class="done-dot">${svg(ic.tick)}</span>`}</button>`;
  }).join('');
  const lastLine = last && (() => { const v = S.ver(last.version_id); return v.questions.filter(q => q.type !== 'text' && last.answers[q.id] != null).slice(0, 3).map(q => `${R.label(q)}: ${R.fmtAnswer(q, last.answers[q.id])}`).join('. '); })();
  root.innerHTML = `<div class="screen"><div class="top"><img class="lockup" src="icons/hownow-care-lockup.svg" alt="HowNow Care"><button class="icon-btn" id="gear" aria-label="Settings">${svg(ic.gear)}</button></div>
    <h1>${greet}${name ? ', ' + esc(name) : ''}</h1><p class="sub">How are you, now?</p>
    <div class="list">${rows}</div>
    ${last ? `<h2>Your last check-in</h2><p class="hint" style="margin-bottom:var(--s2)">${dayLabel(last.ts)}, ${clock(last.ts)}</p><p>${esc(lastLine)}.</p>` : ''}
    ${S.needsBackup() ? `<button class="callout" id="tobk">${svg(ic.warn, 'chev')}<div style="flex:1"><b>Save a backup of your history</b><span>It only lives on this phone. It takes a few seconds.</span></div>${svg(ic.chev, 'chev')}</button>` : ''}
    <h2>Your doctor</h2>
    <button class="callout" id="tosh">${svg(ic.doctor, 'chev')}<div style="flex:1"><b>${rs.length >= 3 ? 'Send your doctor a summary' : 'Share with your doctor'}</b><span>${rs.length >= 3 ? 'One page with your last few weeks' : 'After a few check-ins you can send a one-page summary'}</span></div>${svg(ic.chev, 'chev')}</button></div>`;
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => startFlow(b.dataset.go));
  $('#gear').onclick = () => go('#/settings'); $('#tosh').onclick = () => go('#/doctor'); $('#tobk')?.addEventListener('click', () => go('#/settings'));
}

// ---------------- check-in flow: one question per screen; tap an answer, then Next ----------------
let flow, doneTimer;
function startFlow(setId) { const set = S.mySets().find(s => s.id === setId); flow = { set, a: {}, i: 0, step: 'q', note: '', notice: null }; go('#/checkin'); }
const visibleQs = () => flow.set.version.questions.filter(q => !q.showIf || flow.a[q.showIf.id] === q.showIf.eq);
const lastAnswer = q => { const r = [...S.responses()].reverse().find(x => x.answers[q.id] != null); return r ? r.answers[q.id] : undefined; };
const fmtNum = (q, v) => { const dec = q.step && q.step < 1 ? String(q.step).split('.')[1].length : 0; return v == null ? '' : v.toFixed(dec); };

function viewFlow() {
  if (!flow) return go('#/today');
  tabs.classList.add('hidden');
  if (flow.step === 'done') return viewDone();
  const qs = visibleQs(), total = qs.length;
  const frame = (inner, foot, pct, label) => {
    root.innerHTML = `<div class="flow"><div class="top">${back()}<span class="progress">${label}</span><button class="icon-btn" id="x" aria-label="Close and leave this check-in">${svg(ic.close)}</button></div>
      <div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>${inner}<div class="foot">${foot}</div></div>`;
    $('#x').onclick = () => { flow = null; go('#/today'); };
    $('#back').onclick = () => { flow.notice = null; if (flow.step === 'review') { flow.step = 'q'; flow.i = qs.length - 1; } else if (flow.i > 0) flow.i--; else { flow = null; return go('#/today'); } viewFlow(); };
  };
  if (flow.step === 'review') {
    frame(`<div class="qwrap review"><h1 class="title">Does this look right?</h1><p class="sub">Tap an answer to change it.</p>
      ${qs.map((q, i) => `<button class="rv" data-i="${i}"><span>${esc(R.label(q))}</span><span>${flow.a[q.id] == null ? '<span style="font-weight:400;color:var(--ink-soft)">Skipped</span>' : esc(R.fmtAnswer(q, flow.a[q.id]))}${svg(ic.chev, 'chev')}</span></button>`).join('')}
      <label class="f" for="note">Anything to add? <span class="hint">(optional)</span></label>
      <textarea id="note" rows="3">${esc(flow.note)}</textarea>${flow.set.shared ? '<p class="hint" style="margin-top:var(--s2)">Your care team sees notes only if you chose to share them.</p>' : ''}</div>`,
      `<button class="btn" id="save">Save check-in</button>`, 100, 'Last step');
    root.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { flow.i = +b.dataset.i; flow.step = 'q'; flow.edit = true; viewFlow(); });
    $('#note').oninput = e => flow.note = e.target.value;
    $('#save').onclick = () => { const r = S.addResponse(flow.set.id, Object.fromEntries(Object.entries(flow.a).filter(([, v]) => v !== undefined)), flow.note); flow.saved = r.id; flow.step = 'done'; viewFlow(); };
    return;
  }
  const q = qs[flow.i], v = flow.a[q.id];
  const advance = () => { flow.notice = null; flow.raw = null; const n = visibleQs(); if (flow.edit || flow.i + 1 >= n.length) { flow.step = 'review'; flow.edit = false; } else flow.i++; viewFlow(); };
  const head = `<h1 class="q">${esc(q.prompt)}</h1>`;
  let body, nextText = 'Next';
  const radio = (val, label, extra = '') => `<button class="opt" role="radio" aria-checked="${v === val}" data-v="${esc(JSON.stringify(val))}">${extra}<span class="lbl">${esc(label)}</span>${svg(ic.tick, 'tick')}</button>`;
  if (q.type === 'scale5') body = `${head}<p class="qhelp">${esc(q.help || 'Tap the one that fits best.')}</p><div class="opts" role="radiogroup" aria-label="${esc(q.prompt)}">${[1, 2, 3, 4, 5].map(n => radio(n, q.labels?.[n - 1] || String(n), q.emoji ? `<span class="em" aria-hidden="true">${Library.faces[n - 1]}</span>` : '')).join('')}</div>`;
  else if (q.type === 'scale10') body = `${head}<p class="qhelp">${esc(q.help || '0 is none. 10 is the worst you can imagine.')}</p><div class="nums" role="radiogroup" aria-label="${esc(q.prompt)}">${Array.from({ length: 11 }, (_, n) => radio(n, String(n))).join('')}</div><div class="ends"><span>0 ${esc((q.lowLabel || 'None').toLowerCase())}</span><span>10 ${esc((q.highLabel || 'Worst').toLowerCase())}</span></div>`;
  else if (q.type === 'yesno') body = `${head}${q.help ? `<p class="qhelp">${esc(q.help)}</p>` : '<div style="height:var(--s4)"></div>'}<div class="opts" role="radiogroup" aria-label="${esc(q.prompt)}">${radio(true, 'Yes')}${radio(false, 'No')}</div>`;
  else if (q.type === 'choice') body = `${head}<div style="height:var(--s4)"></div><div class="opts" role="radiogroup" aria-label="${esc(q.prompt)}">${q.options.map(o => radio(o.v, o.label)).join('')}</div>`;
  else if (q.type === 'number') {
    const start = v ?? lastAnswer(q) ?? q.def, shown = flow.raw ?? (start != null ? fmtNum(q, start) : '');
    body = `${head}<p class="qhelp">${q.source === 'device' ? 'Type it in, or use the + and − buttons. Skip it if you did not take it.' : esc(q.help || 'Type a number, or use the + and − buttons.')}</p>
      <label class="f" for="num" style="margin-top:0">${esc(R.label(q))}${q.unit ? ` (${esc(q.unit)})` : ''}</label>
      <div class="stepper"><button id="minus" aria-label="Lower by ${q.step || 1}">−</button><input id="num" type="text" inputmode="decimal" autocomplete="off" value="${esc(shown)}"><button id="plus" aria-label="Raise by ${q.step || 1}">+</button></div>`;
    nextText = 'Next';
  } else body = `${head}<label class="f" for="txt" style="margin-top:0">Your answer <span class="hint">(optional)</span></label><textarea id="txt" rows="4">${esc(v || '')}</textarea>`;
  const notice = flow.notice ? msg(flow.notice.kind, flow.notice.text, flow.notice.confirm ? `<button class="btn secondary sm" id="yes" style="width:100%">${esc(flow.notice.confirm)}</button>` : '') : '';
  frame(`<div class="qwrap">${body}${notice}</div>`, `<button class="btn" id="nx">${nextText}</button><button class="linkbtn" id="skip">Skip this one</button>`, Math.round(flow.i / total * 100) + 4, `Question ${flow.i + 1} of ${total}`);
  root.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { flow.a[q.id] = JSON.parse(b.dataset.v); flow.notice = null; viewFlow(); });
  $('#skip').onclick = () => { flow.a[q.id] = undefined; flow.raw = null; advance(); };
  if (q.type === 'text') { $('#txt').oninput = e => flow.a[q.id] = e.target.value; $('#nx').onclick = advance; return; }
  if (q.type === 'number') {
    const inp = $('#num'), step = q.step || 1, cur = () => { const r = P.parseNumber(q, inp.value); return r.v ?? lastAnswer(q) ?? q.def ?? q.min ?? 0; };
    const bump = d => { const n = Math.round((cur() + d * step) * 1e4) / 1e4; inp.value = fmtNum(q, n); flow.raw = inp.value; flow.notice = null; };
    $('#minus').onclick = () => { bump(-1); inp.focus(); }; $('#plus').onclick = () => { bump(1); inp.focus(); };
    inp.oninput = () => { flow.raw = inp.value; flow.notice = null; }; inp.onkeydown = e => e.key === 'Enter' && $('#nx').click();
    const accept = v => { flow.a[q.id] = v; flow.raw = null; advance(); };
    $('#nx').onclick = () => {
      const r = P.parseNumber(q, inp.value);
      if (r.empty) { flow.notice = { kind: 'caution', text: 'Type a number, use + or −, or choose “Skip this one”.' }; return viewFlow(); }
      if (r.bad) { flow.notice = { kind: 'caution', text: `Numbers only, for example ${fmtNum(q, q.def ?? 98.6)}.` }; return viewFlow(); }
      if (r.unusual && flow.confirmed !== r.v) { flow.notice = { kind: 'caution', text: `That number looks ${r.unusual}. Is ${fmtNum(q, r.v)} right?`, confirm: `Yes, ${fmtNum(q, r.v)} is right` }; flow.pending = r.v; return viewFlow(); }
      accept(r.v);
    };
    if ($('#yes')) $('#yes').onclick = () => accept(flow.pending);
    return;
  }
  $('#nx').onclick = () => { if (v === undefined || v === null) { flow.notice = { kind: 'caution', text: 'Tap one of the choices above, or choose “Skip this one”.' }; return viewFlow(); } advance(); };
}
function viewDone() {
  const link = S.links.find(l => l.status === 'active'), shared = flow.set.shared;
  const next = shared ? `${esc(S.practice.clinician)}'s team can now see this${link && !link.share_notes ? ', without your note' : ''}.` : 'Saved on this phone. You can send your doctor a summary any time from the Doctor tab.';
  root.innerHTML = `<div class="flow"><div class="qwrap" style="display:flex;flex-direction:column;justify-content:center"><div class="check">${svg(ic.tick)}</div><h1>Done. Thank you.</h1><p class="qhelp" style="margin-bottom:var(--s4)">${next}</p>
    <div id="undo-box">${msg('ok', 'Saved. You can change it for the next 10 seconds.', '<button class="btn secondary sm" id="undo" style="width:100%">Undo and edit</button>')}</div></div>
    <div class="foot"><button class="btn" id="fin">Done</button></div></div>`;
  $('#fin').onclick = () => { clearTimeout(doneTimer); flow = null; go('#/today'); };
  $('#undo').onclick = () => { clearTimeout(doneTimer); S.deleteResponse(flow.saved); flow.step = 'review'; viewFlow(); };
  clearTimeout(doneTimer); doneTimer = setTimeout(() => { const b = $('#undo-box'); if (b) b.innerHTML = ''; }, 10000);
}

// ---------------- trends ----------------
const tr = { days: 14, setId: null };
function viewTrends() {
  const sets = S.mySets(), rs = S.responses(); if (!tr.setId || !sets.find(s => s.id === tr.setId)) tr.setId = sets[0].id;
  const s = sets.find(x => x.id === tr.setId), mine = rs.filter(r => r.set_id === s.id);
  const data = R.collect({ sets: [s], responses: mine, days: tr.days });
  root.innerHTML = `<div class="screen"><h1>Trends</h1><p class="sub">${data.count ? `${data.count} check-in${data.count === 1 ? '' : 's'} in this time` : 'Your charts appear after your first check-in.'}</p>
    ${sets.length > 1 ? `<div class="chips" role="tablist">${sets.map(x => `<button class="chip${x.id === s.id ? ' on' : ''}" data-set="${x.id}">${esc(x.title)}</button>`).join('')}</div>` : ''}
    <div class="seg four" role="group" aria-label="Time shown">${[7, 14, 30, 90].map(d => `<button data-d="${d}" class="${tr.days === d ? 'on' : ''}" aria-pressed="${tr.days === d}">${d} days</button>`).join('')}</div>
    ${data.count ? `<div class="tiles"><div class="tile"><div class="n">${data.count}</div><div class="l">check-ins</div></div><div class="tile"><div class="n">${Math.round(P.adherence(mine, Math.min(tr.days, 30)) * Math.min(tr.days, 30))}</div><div class="l">days you checked in</div></div></div>` : ''}
    ${data.blocks[0]?.qs.map(x => `<div style="padding:var(--s5) 0 var(--s3);border-bottom:2px solid var(--line)"><div class="qhead"><b>${esc(R.label(x.q))}</b><span>Average ${x.avg}. Latest ${esc(R.fmtAnswer(x.q, x.latest))}.</span></div>${R.chartFor(x, tr.days, Date.now())}</div>`).join('') || ''}</div>`;
  root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { tr.days = +b.dataset.d; viewTrends(); });
  root.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { tr.setId = b.dataset.set; viewTrends(); });
}

// ---------------- history ----------------
function viewHistory() {
  const rs = [...S.responses()].reverse(); let last = '';
  root.innerHTML = `<div class="screen"><h1>History</h1><p class="sub">${rs.length} check-in${rs.length === 1 ? '' : 's'}</p>${rs.map(r => {
    const set = S.set(r.set_id), v = S.ver(r.version_id), head = dayLabel(r.ts), h = head !== last ? `<h2>${head}</h2>` : ''; last = head;
    return `${h}<div class="card"><div class="qhead"><b>${esc(set.title)}</b><span>${clock(r.ts)}</span></div>
      ${v.questions.filter(q => r.answers[q.id] != null).map(q => `<span class="pill${P.isFlagged(q, r.answers[q.id]) ? ' alert' : ''}">${esc(R.label(q))}: ${esc(R.fmtAnswer(q, r.answers[q.id]))}</span>`).join('')}${r.note ? `<p style="margin:var(--s3) 0 0">${esc(r.note)}</p>` : ''}
      <button class="btn secondary sm" data-del="${r.id}" style="margin-top:var(--s3)">Delete this check-in</button></div>`;
  }).join('') || '<p class="hint">Your check-ins will show up here.</p>'}</div>`;
  root.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const r = S.responses().find(x => x.id === b.dataset.del); S.deleteResponse(r.id); viewHistory(); toast('Deleted.', () => { S.addResponse(r.set_id, r.answers, r.note, r.ts); viewHistory(); }); });
}

// ---------------- doctor tab ----------------
function viewDoctor() {
  const links = S.links, n = S.responses().length;
  root.innerHTML = `<div class="screen"><h1>Doctor</h1><p class="sub">You decide what your doctor sees.</p>
    <button class="callout" id="sum">${svg(ic.doctor, 'chev')}<div style="flex:1"><b>Visit summary</b><span>${n ? 'One page to print, save or send before your visit' : 'Ready after your first check-in'}</span></div>${svg(ic.chev, 'chev')}</button>
    <h2>Connect to your care team</h2><p class="hint">Did your doctor give you a code? Enter it to get their questions. They only see what you agree to.</p>
    <label class="f" for="code" style="margin-top:0">Code from your doctor</label>
    <input id="code" type="text" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;letter-spacing:.12em"><div style="height:var(--s4)"></div><button class="btn secondary" id="join">Connect</button>
    ${links.map(l => `<div class="card" style="margin-top:var(--s5)"><div class="qhead"><b>${esc(S.practice.name)}</b><span class="tag ${l.status === 'active' ? '' : 'mute'}">${l.status === 'active' ? 'Sharing' : 'Paused'}</span></div>
      <p class="hint">${esc(S.practice.clinician)} asks you ${l.set_ids.length} check-in${l.set_ids.length === 1 ? '' : 's'}: ${l.set_ids.map(id => esc(S.set(id).title)).join(', ')}.</p>
      ${sw('share_notes', l.share_notes, 'Share my notes')}${sw('share_device', l.share_device, 'Share watch and thermometer readings')}${sw('share_private', l.share_private, 'Also share my personal check-ins')}
      <div class="stack" style="margin-top:var(--s4)"><button class="btn secondary" data-pause="${l.id}">${l.status === 'active' ? 'Pause sharing' : 'Resume sharing'}</button><button class="btn danger" data-stop="${l.id}">Stop sharing for good</button></div></div>`).join('')}
    ${S.log.length ? `<h2>Who looked at your data</h2><div class="list">${S.log.slice(-5).reverse().map(e => `<div class="item"><div class="grow">${esc(e.who)} ${esc(e.action)}<div class="hint">${dayLabel(e.ts)}, ${clock(e.ts)}</div></div></div>`).join('')}</div>` : ''}
    <h2>For doctors</h2><button class="item" id="pro" style="border-top:2px solid var(--line)"><div class="grow"><div class="t">Preview the doctor's view</div><div class="hint">Sample patients. See how a care team sets questions and reads results.</div></div>${svg(ic.chev, 'chev')}</button></div>`;
  $('#sum').onclick = () => go('#/share'); $('#pro').onclick = () => go('#/pro');
  const join = () => { const c = $('#code').value; try { S.previewInvite(c); go('#/connect/' + c.toUpperCase().replace(/[^A-Z0-9]/g, '')); } catch (e) { toast(e.message); } };
  $('#join').onclick = join; $('#code').onkeydown = e => e.key === 'Enter' && join();
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { S.updateLink(links[0].id, { [b.dataset.k]: !links[0][b.dataset.k] }); viewDoctor(); });
  root.querySelectorAll('[data-pause]').forEach(b => b.onclick = () => { const l = links[0], was = l.status; S.updateLink(l.id, { status: was === 'active' ? 'paused' : 'active' }); viewDoctor(); toast(was === 'active' ? 'Sharing is paused. Your care team cannot see new answers.' : 'Sharing is on again.'); });
  root.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => { const copy = links.splice(0, links.length); S.save(); viewDoctor(); toast('Disconnected from your care team.', () => { S.links.push(...copy); S.save(); viewDoctor(); }); });
}
function viewConnect(code) {
  let pv; try { pv = S.previewInvite(code); } catch (e) { toast(e.message); return go('#/doctor'); }
  tabs.classList.add('hidden');
  const sh = { notes: true, device: true, private: false }, qn = pv.sets.reduce((n, s) => n + s.questions.length, 0);
  const draw = () => {
    root.innerHTML = `<div class="screen"><div class="top">${back()}<span></span></div>
    <h1 class="title">${esc(pv.clinician)} would like to follow along</h1><p class="sub">${esc(pv.practice)} would ask you ${qn} questions, about ${secs(pv.sets.flatMap(s => s.questions))} seconds a day.</p>
    ${pv.sets.map(s => `<div class="card"><b>${esc(s.title)}</b><p class="hint" style="margin:4px 0 0">${s.cadence.perWeek ? 'Weekly' : s.cadence.perDay > 1 ? s.cadence.perDay + ' times a day' : 'Daily'}: ${s.questions.map(q => esc(R.label(q))).join(', ')}</p></div>`).join('')}
    <h2>What they will see</h2>${P.describeSharing(pv.sets, sh).map(t => `<p style="margin:0 0 var(--s2)">• ${esc(t)}</p>`).join('')}<p class="hint" style="margin-top:var(--s3)">They do not see your personal check-ins unless you turn that on. You can pause or stop at any time.</p>
    <h2>Your choices</h2>${sw('notes', sh.notes, 'Share my notes')}${sw('device', sh.device, 'Share watch and thermometer readings')}${sw('private', sh.private, 'Also share my personal check-ins')}
    <div class="stack" style="margin-top:var(--s6)"><button class="btn" id="ok">Accept and connect</button><button class="btn secondary" id="no">Not now</button></div></div>`;
    $('#back').onclick = $('#no').onclick = () => go('#/doctor');
    root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { sh[b.dataset.k] = !sh[b.dataset.k]; draw(); });
    $('#ok').onclick = () => { S.acceptInvite(code, sh); go('#/today'); toast('Connected. Your new questions are on the Today screen.'); };
  }; draw();
}

// ---------------- visit summary ----------------
const shr = { days: 30 };
function viewShare() {
  const sets = S.mySets(), rs = S.responses(), name = S.profile.name;
  const data = R.collect({ sets, responses: rs, days: shr.days }), opt = { name, title: 'Health summary' };
  root.innerHTML = `<div class="screen"><div class="top noprint">${back()}<span class="progress">Visit summary</span><span style="width:56px"></span></div>
    <div class="noprint"><h1>Ready for your visit</h1><p class="sub">One page, made from your own check-ins. Look it over, then send it your way.</p>
    <div class="seg" style="margin-bottom:var(--s5)" role="group" aria-label="Time covered">${[14, 30, 90].map(d => `<button data-d="${d}" class="${shr.days === d ? 'on' : ''}" aria-pressed="${shr.days === d}">${d === 90 ? '3 months' : d + ' days'}</button>`).join('')}</div></div>
    ${R.html(data, opt)}
    ${data.count ? '' : '<p class="hint noprint" style="margin-top:var(--s3)">Do a check-in first, and your summary will fill in here.</p>'}
    <div class="stack noprint" style="margin-top:var(--s5)"><button class="btn" id="share">Send or save</button><button class="btn secondary" id="print">Print or save as PDF</button><div class="row2"><button class="btn secondary" id="copy">Copy as text</button><button class="btn secondary" id="csv">Spreadsheet</button></div></div></div>`;
  $('#back').onclick = () => history.length > 1 ? history.back() : go('#/doctor');
  root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { shr.days = +b.dataset.d; viewShare(); });
  const text = R.text(data, opt), csv = R.csv(sets, rs.filter(r => r.ts >= data.from)), need = () => { if (!data.count) { toast('Do a check-in first, then your summary is ready.'); return true; } };
  $('#print').onclick = () => need() || window.print();
  $('#copy').onclick = async () => { if (need()) return; try { await navigator.clipboard.writeText(text); toast('Copied. You can paste it into a message or your patient portal.'); } catch { toast('Copying is not available here.'); } };
  $('#csv').onclick = () => { if (need()) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'check-ins.csv'; a.click(); };
  $('#share').onclick = async () => {
    if (need()) return; const file = new File([csv], 'check-ins.csv', { type: 'text/csv' });
    try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'Health summary', text, files: [file] }); else if (navigator.share) await navigator.share({ title: 'Health summary', text }); else { await navigator.clipboard.writeText(text); toast('Copied. You can paste it into a message.'); } } catch {}
  };
}

// ---------------- settings ----------------
function viewSettings() {
  const st = S.settings, size = st.size || 'standard';
  root.innerHTML = `<div class="screen"><div class="top">${back()}<span class="progress">Settings</span><span style="width:56px"></span></div><h1>Settings</h1>
    <label class="f" for="nm">Your name</label><input id="nm" type="text" value="${esc(S.profile.name)}">
    <h2>Text size</h2><div class="seg" role="group" aria-label="Text size">${[['standard', 'Standard'], ['large', 'Larger'], ['largest', 'Largest']].map(([k, l]) => `<button data-size="${k}" class="${size === k ? 'on' : ''}" aria-pressed="${size === k}">${l}</button>`).join('')}</div>
    <p class="hint" style="margin-top:var(--s3)">HowNow also follows your phone's text size setting.</p>
    <h2>Reminders</h2><div class="card">${sw('rem', st.remind, 'Check-in reminders', 'Spread through the day')}
    <label class="f">Times per day</label><select id="per">${[1, 2, 3, 4, 5].map(n => `<option ${n === st.perDay ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <div class="row2"><div><label class="f" for="from">From</label><input id="from" type="time" value="${st.from}"></div><div><label class="f" for="to">Until</label><input id="to" type="time" value="${st.to}"></div></div>
    <p class="hint" style="margin-top:var(--s3)">These reminders only appear while HowNow is open on your phone. For reminders that always ring, add them to your phone's calendar.</p>
    <button class="btn secondary" id="ics" style="margin-top:var(--s3)">Add daily reminders to my calendar</button></div>
    <h2>Put HowNow on your home screen</h2><div class="card">${installNote()}</div>
    <h2>Your data</h2><p class="hint">Kept only on this phone. If you clear your browser data or lose the phone, it is gone, so save a backup now and then. You can send a summary to your doctor from the Doctor tab.</p>
    <p class="hint">${st.lastBackup ? 'Last backup: ' + new Date(st.lastBackup).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' }) + '.' : 'You have not saved a backup yet.'}</p>
    <div class="stack"><button class="btn secondary" id="bk">Save a backup file</button><button class="btn secondary" id="rs">Restore from a backup</button><button class="btn secondary" id="old">Bring in history from the old app</button></div><input id="rsf" type="file" accept="application/json,.json" hidden><input id="oldf" type="file" accept=".csv,text/csv" hidden>
    <div id="wipebox" style="margin-top:var(--s4)"><button class="btn danger" id="wipe">Delete all my data</button></div>
    <p class="hint" style="margin-top:var(--s6)">HowNow Care · version 0.1 preview</p></div>`;
  $('#back').onclick = () => go('#/today'); $('#nm').onchange = e => S.setProfile({ name: e.target.value.trim() });
  root.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { S.setSettings({ size: b.dataset.size }); applySize(); viewSettings(); });
  $('[data-k=rem]').onclick = async () => { if (!st.remind && 'Notification' in window && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return toast('Notifications are turned off in your browser settings.'); S.setSettings({ remind: !st.remind }); schedule(); viewSettings(); };
  $('#per').onchange = e => { S.setSettings({ perDay: +e.target.value }); schedule(); }; $('#from').onchange = e => { S.setSettings({ from: e.target.value }); schedule(); }; $('#to').onchange = e => { S.setSettings({ to: e.target.value }); schedule(); };
  $('#ics').onclick = async () => {
    const file = new File([reminderIcs(st)], 'hownow-reminders.ics', { type: 'text/calendar' });
    try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'HowNow reminders', files: [file] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); } } catch { return; }
    toast('Open the file to add the reminders to your calendar. Change or delete them there any time.');
  };
  $('#inst')?.addEventListener('click', async () => { const e = deferredInstall; deferredInstall = null; if (e) { e.prompt(); await e.userChoice.catch(() => {}); } viewSettings(); });
  $('#bk').onclick = async () => {
    const file = new File([JSON.stringify(S.exportBackup())], `hownow-backup-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ title: 'HowNow backup', files: [file] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); } } catch { return; }
    S.markBackedUp(); viewSettings(); toast('Backup saved. Keep the file somewhere safe, like your email or Google Drive.');
  };
  $('#rs').onclick = () => $('#rsf').click();
  $('#rsf').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = S.importBackup(JSON.parse(await f.text())); applySize(); go('#/today'); toast(`Restored ${n} check-in${n === 1 ? '' : 's'}.`); } catch (err) { toast(err instanceof SyntaxError ? 'That file is not a HowNow backup.' : err.message); }
  };
  $('#old').onclick = () => $('#oldf').click();
  $('#oldf').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const { entries, skipped } = Legacy.parseLegacy(await f.text()); if (!entries.length) throw new Error('No check-ins were found in that file.');
      const r = S.importLegacy(entries); go('#/today');
      toast(r.added ? `Brought in ${r.added} check-in${r.added === 1 ? '' : 's'}.${r.skipped + skipped ? ` ${r.skipped + skipped} skipped.` : ''}` : 'Those check-ins were already here.');
    } catch (err) { toast(err.message); }
  };
  // Irreversible step: the safe choice is the big filled button, the risky one is outlined.
  $('#wipe').onclick = () => { $('#wipebox').innerHTML = `<div class="card"><b>Delete everything?</b><p style="margin:var(--s2) 0 var(--s4)">Every check-in will be removed, and you will be disconnected from your care team. This cannot be undone.</p><div class="stack"><button class="btn" id="keep">Keep my history</button><button class="btn danger" id="del">Delete all my history</button></div></div>`; $('#keep').onclick = viewSettings; $('#del').onclick = () => { S.reset(); applySize(); go('#/today'); }; };
}
// Install help. Android Chrome offers a real install button when the browser allows it; otherwise show steps for each phone.
let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function installNote() {
  if (installed()) return '<p style="margin:0">HowNow is already on your home screen.</p>';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const steps = (t, l) => `<p style="margin:var(--s3) 0 var(--s1)"><b>${t}</b></p><ol style="margin:0;padding-left:1.3em">${l.map(x => `<li>${x}</li>`).join('')}</ol>`;
  return `<p style="margin:0">Open HowNow from its own icon, like any other app. It works without a connection too.</p>${deferredInstall ? '<button class="btn" id="inst" style="margin-top:var(--s3)">Add to home screen</button>' : ''}
    ${ios ? '' : steps('On Android (Chrome)', ['Tap the three dots at the top right.', 'Tap "Add to Home screen", then "Install".'])}
    ${steps('On iPhone (Safari)', ['Tap the Share button, the square with an arrow.', 'Scroll down and tap "Add to Home Screen", then "Add".'])}
    ${ios ? steps('On Android (Chrome)', ['Tap the three dots at the top right.', 'Tap "Add to Home screen", then "Install".']) : ''}`;
}
// Daily repeating calendar events at the same spread-out times as the in-app reminders, each with an alert at the start.
function reminderIcs(st) {
  const [fh, fm] = st.from.split(':').map(Number), [th, tm] = st.to.split(':').map(Number), a = fh * 60 + fm, b = th * 60 + tm, seg = (b - a) / st.perDay, pad = n => String(n).padStart(2, '0');
  const d = new Date(), day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`, stamp = d.toISOString().replace(/[-:]|\.\d+/g, '');
  const ev = Array.from({ length: st.perDay }, (_, i) => { const m = Math.round(a + seg * (i + .5)); return ['BEGIN:VEVENT', `UID:hownow-${i}-${day}@hownow.care`, `DTSTAMP:${stamp}`, `DTSTART:${day}T${pad(Math.floor(m / 60))}${pad(m % 60)}00`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'SUMMARY:HowNow check-in', 'DESCRIPTION:A quick check-in. Open HowNow Care on your phone.', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:HowNow check-in', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'); });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HowNow Care//EN', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}
// reminders: best-effort timers while the app is open (see README)
let timers = [];
function schedule() {
  timers.forEach(clearTimeout); timers = []; const st = S.settings; if (!st.remind) return;
  const [fh, fm] = st.from.split(':').map(Number), [th, tm] = st.to.split(':').map(Number), a = P.startOfDay(Date.now()) + (fh * 60 + fm) * 6e4, b = P.startOfDay(Date.now()) + (th * 60 + tm) * 6e4, seg = (b - a) / st.perDay;
  for (let i = 0; i < st.perDay; i++) { const t = a + seg * (i + .5), d = t - Date.now(); if (d > 0 && b > a) timers.push(setTimeout(async () => { const reg = await navigator.serviceWorker?.ready; if (reg && Notification.permission === 'granted') reg.showNotification('Time for a quick check-in', { body: 'It takes about a minute.', icon: 'icons/icon-192.png', tag: 'checkin' }); }, d)); }
}

// ---------------- router ----------------
const TABS = [['today', 'Today', ic.today], ['trends', 'Trends', ic.trends], ['history', 'History', ic.history], ['doctor', 'Doctor', ic.doctor]];
function route() {
  const [, name = 'today', arg] = location.hash.split('/');
  window.scrollTo(0, 0); if (keepToast) keepToast = false; else $('#toast').classList.remove('show');
  if (name !== 'checkin') clearTimeout(doneTimer);
  if (name === 'pro') { tabs.classList.add('hidden'); return Pro.render(S, arg, root, { go, toast }); }
  if (!S.profile.onboarded) return viewWelcome();
  const views = { today: viewToday, trends: viewTrends, history: viewHistory, doctor: viewDoctor, share: viewShare, settings: viewSettings, checkin: viewFlow, connect: () => viewConnect(arg) };
  const fullscreen = ['checkin', 'connect', 'share', 'settings'].includes(name);
  tabs.classList.toggle('hidden', fullscreen);
  tabs.innerHTML = TABS.map(([k, l, p]) => `<a href="#/${k}" class="${k === name || (k === 'doctor' && name === 'share') ? 'on' : ''}" ${k === name ? 'aria-current="page"' : ''}>${svg(p)}${l}</a>`).join('');
  (views[name] || viewToday)();
}
addEventListener('hashchange', route);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch(() => {});
route(); schedule();
