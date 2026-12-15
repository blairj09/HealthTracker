// Doctor preview: sample patients and a working question-set builder + invite flow, backed by the local store.
const Pro = (() => {
  const P = Policy, R = Report, esc = R.esc, svgc = '<svg class="chev" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  const fdt = ts => ts ? new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '—';
  const ago = (ts, now) => { if (!ts) return 'Never'; const d = Math.round((P.startOfDay(now) - P.startOfDay(ts)) / P.DAY); return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago'; };
  let S, root, ctx, range = 30, draft = null;
  const CAD = [['1d', 'Once a day', { perDay: 1 }], ['2d', 'Twice a day', { perDay: 2 }], ['3d', '3 times a day', { perDay: 3 }], ['1w', 'Once a week', { perWeek: 1 }]];
  const cadKey = c => c.perWeek ? '1w' : c.perDay >= 3 ? '3d' : c.perDay === 2 ? '2d' : '1d';
  const TYPES = [['scale10', '0 to 10 scale'], ['scale5', '1 to 5 faces'], ['yesno', 'Yes / no'], ['number', 'Number'], ['choice', 'Choice'], ['text', 'Free text']];

  function shell(tab, inner) {
    root.innerHTML = `<div class="pro-bar"><span>Demo workspace with sample patients. Nothing is sent anywhere.</span><a href="#/doctor">Back to the patient app</a></div>
    <div class="pro"><div class="nav">${[['patients', 'Patients'], ['sets', 'Questions'], ['invite', 'Invite'], ['pricing', 'Pricing']].map(([k, l]) => `<a href="#/pro/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}<span style="flex:1"></span><span class="hint" style="align-self:center">${esc(S.practice.name)}</span></div>${inner}</div>`;
  }

  function patients() {
    const rows = S.roster().sort((a, b) => b.flags.length - a.flags.length || (a.adherence - b.adherence));
    shell('patients', `<h1>Patients</h1><p class="sub">${rows.length} connected. Flags use the alert levels you set on each question.</p>
      <table class="t"><thead><tr><th>Patient</th><th>Status</th><th class="hide-sm">Last check-in</th><th>This week</th><th class="hide-sm">Main symptom, 14 days</th><th></th></tr></thead><tbody>${rows.map(r => {
      const q0 = r.sets[0] && S.curVer(r.sets[0]).questions.find(q => q.type === 'scale10' || q.type === 'scale5'), pts = q0 ? P.points(S.curVer(r.sets[0]), r.visible.filter(v => v.set_id === r.sets[0].id), q0.id) : [];
      return `<tr class="go" data-id="${r.id}"><td><b>${esc(r.name)}</b>${r.sample ? '' : ' <span class="tag">live</span>'}</td>
        <td>${r.link.status !== 'active' ? '<span class="tag mute">Paused by patient</span>' : r.flags.length ? `<span class="tag warn">${esc(R.label(r.flags[0]))}${r.flags.length > 1 ? ' +' + (r.flags.length - 1) : ''} high</span>` : '<span class="tag">Stable</span>'}</td>
        <td class="hide-sm">${ago(r.last, S.now)}</td><td><span class="meter"><i style="width:${Math.round(r.adherence * 100)}%"></i></span>${Math.round(r.adherence * 7)}/7 days</td>
        <td class="hide-sm">${Charts.spark(pts, { now: S.now, min: 0, max: 10 })}</td><td>${svgc}</td></tr>`;
    }).join('')}</tbody></table>`);
    root.querySelectorAll('tr.go').forEach(t => t.onclick = () => ctx.go('#/pro/p~' + t.dataset.id));
  }

  function patient(id) {
    const r = S.patientData(id); if (!r) return ctx.go('#/pro/patients');
    const draw = () => {
      const sets = r.sets.map(s => ({ id: s.id, title: s.title, version: S.curVer(s) })), data = R.collect({ sets, responses: r.visible, days: range, now: S.now });
      shell('patients', `<a class="link" href="#/pro/patients">← All patients</a><h1 style="margin-top:8px">${esc(r.name)}</h1>
        <p class="sub">${r.link.status === 'active' ? `Sharing since ${fdt(r.link.created_at)}. ` : ''}Notes ${r.link.share_notes ? 'shared' : '<b>not</b> shared'} · watch readings ${r.link.share_device ? 'shared' : '<b>not</b> shared'} · personal check-ins ${r.link.share_private ? 'shared' : 'not shared'}.</p>
        ${r.link.status !== 'active' ? '<div class="card"><b>The patient has paused sharing.</b><p class="hint" style="margin:4px 0 0">You will see new answers when they resume.</p></div>' : `
        ${r.flags.length ? `<div class="card" style="background:var(--warn-soft);border-color:transparent"><b style="color:var(--warn)">Above your alert levels at the last check-in</b><p style="margin:4px 0 0">${r.flags.map(q => esc(R.label(q))).join(', ')}</p></div>` : ''}
        <div class="seg" style="margin:18px 0;max-width:320px">${[14, 30, 90].map(d => `<button data-d="${d}" class="${range === d ? 'on' : ''}">${d} days</button>`).join('')}</div>
        <div class="grid2">${data.blocks.flatMap(b => b.qs).map(x => `<div class="card"><div class="qhead"><b>${esc(R.label(x.q))}</b><span>avg ${x.avg} · latest ${esc(R.fmtAnswer(x.q, x.latest))}</span></div>${R.chartFor(x, range, S.now)}</div>`).join('') || '<p class="hint">No shared answers in this period.</p>'}</div>
        ${data.notes.length ? `<h2>Notes from the patient</h2><div class="list">${data.notes.slice(0, 8).map(n => `<div class="item"><span class="hint" style="width:64px">${fdt(n.ts)}</span><div class="grow">${esc(n.text)}</div></div>`).join('')}</div>` : ''}`}
        <h2>Assigned questions</h2>${S.practiceSets().map(s => `<label class="switch" style="cursor:pointer"><span>${esc(s.title)} <span class="hint">· ${s.version.questions.length} questions</span></span><input type="checkbox" data-set="${s.id}" ${r.link.set_ids.includes(s.id) ? 'checked' : ''} style="width:22px;height:22px"></label>`).join('')}
        <p class="hint" style="margin-top:14px">Every time you open a patient, it is recorded in their access log.</p>`);
      root.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { range = +b.dataset.d; draw(); });
      root.querySelectorAll('[data-set]').forEach(c => c.onchange = () => { const ids = [...root.querySelectorAll('[data-set]:checked')].map(x => x.dataset.set); S.assign(id, ids); ctx.toast('Assignments updated'); });
    }; draw();
  }

  function sets() {
    shell('sets', `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px"><div><h1>Questions</h1><p class="sub">Build check-ins and assign them to patients. Edits create a new version, and old answers keep their original wording.</p></div><button class="btn inline accent" id="new" style="min-height:48px;flex:none">New check-in</button></div>
      <div class="list">${S.practiceSets().map(s => `<button class="item" data-id="${s.id}"><div class="grow"><div class="t">${esc(s.title)} <span class="tag mute">v${s.current_version}</span></div><div class="hint">${s.version.questions.length} questions · ${CAD.find(c => c[0] === cadKey(s.cadence))[1].toLowerCase()} · assigned to ${S.roster().filter(r => r.link.set_ids.includes(s.id)).length} patients</div></div>${svgc}</button>`).join('')}</div>
      <h2>Start from a template</h2><div class="grid2">${Library.LIBRARY.map(l => `<button class="card" data-lib="${l.key}" style="text-align:left"><b>${esc(l.title)}</b><p class="hint" style="margin:4px 0 0">${esc(l.blurb)}</p></button>`).join('')}</div>`);
    root.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { const s = S.practiceSets().find(x => x.id === b.dataset.id); draft = { id: s.id, title: s.title, cadence: s.cadence, questions: structuredClone(s.version.questions) }; ctx.go('#/pro/edit'); });
    root.querySelectorAll('[data-lib]').forEach(b => b.onclick = () => { const l = Library.LIBRARY.find(x => x.key === b.dataset.lib); draft = { title: l.title, cadence: l.cadence, questions: structuredClone(l.questions) }; ctx.go('#/pro/edit'); });
    $('#new').onclick = () => { draft = { title: 'New check-in', cadence: { perDay: 1 }, questions: [{ id: 'q1', type: 'scale10', prompt: 'How is your pain?' }] }; ctx.go('#/pro/edit'); };
  }
  const $ = s => root.querySelector(s);

  function edit() {
    if (!draft) return ctx.go('#/pro/sets');
    const d = draft, slug = (t, used) => { let b = (t.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 18) || 'q'), s = b, i = 2; while (used.has(s)) s = b + i++; return s; };
    const draw = () => {
      shell('sets', `<a class="link" href="#/pro/sets">← Questions</a><h1 style="margin-top:8px">${d.id ? 'Edit check-in' : 'New check-in'}</h1>
        <div class="grid2"><div><label class="f" for="ti">Name patients see</label><input id="ti" type="text" value="${esc(d.title)}"></div><div><label class="f" for="cad">How often</label><select id="cad">${CAD.map(c => `<option value="${c[0]}" ${c[0] === cadKey(d.cadence) ? 'selected' : ''}>${c[1]}</option>`).join('')}</select></div></div>
        <h2>Questions · about ${Math.max(10, d.questions.length * 4)} seconds for the patient</h2>
        ${d.questions.map((q, i) => `<div class="qrow" data-i="${i}"><input data-f="prompt" type="text" value="${esc(q.prompt)}" aria-label="Question"><select data-f="type" aria-label="Type">${TYPES.map(t => `<option value="${t[0]}" ${t[0] === q.type ? 'selected' : ''}>${t[1]}</option>`).join('')}</select>
          <input data-f="alertAt" type="number" placeholder="Flag at" value="${q.alertAt === true ? 1 : q.alertAt ?? ''}" aria-label="Flag at or above" ${q.type === 'text' ? 'disabled' : ''}>
          <span style="display:flex"><button class="icon-btn" data-up="${i}" aria-label="Move up" style="width:28px;height:28px;margin:0"><svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2"><path d="M6 15l6-6 6 6"/></svg></button><button class="icon-btn" data-rm="${i}" aria-label="Remove" style="width:28px;height:28px;margin:0"><svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span>
          ${q.type === 'choice' ? `<input data-f="options" type="text" style="grid-column:1/-1" placeholder="Options, separated by commas" value="${esc((q.options || []).map(o => o.label).join(', '))}">` : ''}
          ${q.type === 'number' ? `<div style="grid-column:1/-1;display:flex;gap:10px;align-items:center"><input data-f="unit" type="text" placeholder="Unit (bpm, °F…)" value="${esc(q.unit || '')}" style="max-width:160px"><label class="hint"><input type="checkbox" data-f="device" ${q.source === 'device' ? 'checked' : ''}> comes from a watch or thermometer</label></div>` : ''}</div>`).join('')}
        <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><button class="btn soft sm" id="add">+ Add a question</button><select id="lib" style="width:auto;min-height:40px;padding:8px 14px;border-radius:99px"><option value="">Add from templates…</option>${Library.LIBRARY.flatMap(l => l.questions.map((q, i) => `<option value="${l.key}:${i}">${esc(l.title)} · ${esc(q.prompt.slice(0, 40))}</option>`)).join('')}</select></div>
        <p class="hint" style="margin-top:14px">"Flag at" marks answers at or above that value in the patient list. It is your threshold, not a diagnosis.</p>
        <div style="margin-top:22px;display:flex;gap:10px"><button class="btn inline accent" id="save" style="min-height:52px">Save${d.id ? ' as new version' : ''}</button>${d.id ? '<button class="btn inline line warn" id="arch" style="min-height:52px">Archive</button>' : ''}</div>`);
      $('#ti').oninput = e => d.title = e.target.value; $('#cad').onchange = e => d.cadence = CAD.find(c => c[0] === e.target.value)[2];
      root.querySelectorAll('.qrow').forEach(row => { const i = +row.dataset.i, q = d.questions[i];
        row.querySelectorAll('[data-f]').forEach(inp => inp.onchange = () => { const f = inp.dataset.f;
          if (f === 'type') { q.type = inp.value; if (q.type === 'choice' && !q.options) q.options = [{ v: 'a', label: 'Option A' }, { v: 'b', label: 'Option B' }]; draw(); }
          else if (f === 'alertAt') { q.alertAt = inp.value === '' ? undefined : q.type === 'yesno' ? true : +inp.value; }
          else if (f === 'options') q.options = inp.value.split(',').map(s => s.trim()).filter(Boolean).map((l, k) => ({ v: slug(l, new Set()), label: l }));
          else if (f === 'device') { q.source = inp.checked ? 'device' : undefined; }
          else q[f] = inp.value; }); });
      root.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { d.questions.splice(+b.dataset.rm, 1); draw(); });
      root.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i) [d.questions[i - 1], d.questions[i]] = [d.questions[i], d.questions[i - 1]]; draw(); });
      $('#add').onclick = () => { d.questions.push({ id: slug('q', new Set(d.questions.map(q => q.id))), type: 'scale10', prompt: '' }); draw(); };
      $('#lib').onchange = e => { const [k, i] = e.target.value.split(':'), q = structuredClone(Library.LIBRARY.find(l => l.key === k).questions[+i]); q.id = slug(q.id, new Set(d.questions.map(x => x.id))); d.questions.push(q); draw(); };
      $('#save').onclick = () => {
        const used = new Set(); d.questions.forEach(q => { if (!q.id || used.has(q.id)) q.id = slug(q.prompt, used); used.add(q.id); });
        if (!d.title.trim() || !d.questions.length || d.questions.some(q => !q.prompt.trim())) return ctx.toast('Give it a name and fill in every question');
        const s = S.saveSet({ ...d, title: d.title.trim() }); draft = null; ctx.toast(`Saved as version ${s.current_version}`); ctx.go('#/pro/sets');
      };
      if ($('#arch')) $('#arch').onclick = () => { S.archiveSet(d.id); draft = null; ctx.go('#/pro/sets'); };
    }; draw();
  }

  function invite(code) {
    const ps = S.practiceSets();
    shell('invite', `<h1>Invite a patient</h1><p class="sub">Choose what you want to ask. Your patient enters the code in the app, sees exactly what you ask and what you will see, and decides whether to join.</p>
      <div class="list">${ps.map(s => `<label class="switch" style="cursor:pointer"><span>${esc(s.title)} <span class="hint">· ${s.version.questions.length} questions</span></span><input type="checkbox" data-set="${s.id}" ${s.id === 'set-onc' ? 'checked' : ''} style="width:22px;height:22px"></label>`).join('')}</div>
      <button class="btn inline accent" id="mk" style="margin-top:18px;min-height:52px">Create invite code</button>
      ${code ? `<div class="card" style="margin-top:22px;text-align:center"><div class="hint">Give your patient this code</div><div class="code" style="margin:12px 0">${code.slice(0, 4)} ${code.slice(4)}</div><p class="hint">Valid for 14 days. In the real service this can also be sent by email or a QR code.</p>
        <button class="btn inline soft" id="as" style="min-height:48px">Try it as the patient</button></div>` : ''}
      ${S.openInvites().length ? `<h2>Open invitations</h2><div class="list">${S.openInvites().map(i => `<div class="item"><span class="code" style="font-size:1.1rem">${i.code}</span><span class="hint grow">${i.set_ids.length} check-in${i.set_ids.length === 1 ? '' : 's'}</span></div>`).join('')}</div>` : ''}`);
    $('#mk').onclick = () => { const ids = [...root.querySelectorAll('[data-set]:checked')].map(x => x.dataset.set); if (!ids.length) return ctx.toast('Pick at least one check-in'); ctx.go('#/pro/invite~' + S.createInvite(ids, '')); };
    if ($('#as')) $('#as').onclick = () => ctx.go('#/connect/' + code);
  }

  function pricing() {
    const tier = (n, price, who, feats, hl) => `<div class="card ${hl ? 'hl' : ''}"><b>${n}</b>${hl ? ' <span class="tag">Suggested</span>' : ''}<div class="amt" style="margin:8px 0 2px">${price}</div><div class="hint" style="margin-bottom:12px">${who}</div>${feats.map(f => `<p style="margin:0 0 6px;font-size:.92rem">• ${f}</p>`).join('')}</div>`;
    shell('pricing', `<h1>Pricing</h1><p class="sub">Draft for discussion. Patients are always free. Practices pay by active patients, meaning anyone who checked in during the month.</p>
      <div class="price">${tier('Patient', 'Free', 'For individuals, always', ['Unlimited check-ins and trends', 'Visit summary to print or send', 'Data stays on your device'])}
      ${tier('Starter', '$149<small>/mo</small>', 'Up to 25 active patients', ['Question builder and templates', 'Alert levels and patient list', 'Email support'])}
      ${tier('Practice', '$449<small>/mo</small>', 'Up to 100 active patients', ['Everything in Starter', 'Multiple clinicians', 'Access logs and exports', 'Signed BAA'], true)}
      ${tier('Clinic', '$1,199<small>/mo</small>', 'Up to 300 active patients', ['Everything in Practice', 'SSO and audit reports', 'Priority support'])}</div>
      <p class="hint" style="margin-top:18px">Beyond a tier: $4 per additional active patient. Health systems: custom pricing. See docs/pricing.md for the alternatives and the cost math.</p>`);
  }

  function render(store, arg = 'patients', rootEl, c) {
    S = store; root = rootEl; ctx = c; const [k, id] = arg.split('~');
    if (k === 'p') return patient(id);
    ({ patients, sets, edit, invite: () => invite(id), invite_: () => invite(id), pricing }[k] || patients)();
  }
  return { render };
})();
