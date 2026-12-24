// Voice check-in demo: patient view on the left, care team view on the right, sharing one in-memory state.
(() => {
  const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M9 31L32 10l23 21v21a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5Z" fill="#1E5A4A" stroke="#1E5A4A" stroke-width="4" stroke-linejoin="round"/><path d="M21 38l8 8 15-17" fill="none" stroke="#FBF6EE" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SAMPLES = [
    ['Mild day', 'Feeling pretty good today, just a little tired. No fever.'],
    ['Fever', 'I woke up shivering and my temperature was 101.3 this morning.'],
    ['Rough day', 'Pretty rough. I threw up twice, my pain is a 7, and I can barely eat.'],
    ['Chest pain', 'I have some chest pain and I feel dizzy.'],
  ];
  const OTHERS = [
    { name: 'Ruth A. (sample)', status: 'Stable', level: 0, last: 'Today, 8:10 am', days: 7, note: 'Tiredness 3, pain 2' },
    { name: 'Daniel K. (sample)', status: 'Needs attention', level: 1, last: 'Today, 7:42 am', days: 5, note: 'Nausea 8 for 2 days, eating less' },
    { name: 'Maria L. (sample)', status: 'Stable', level: 0, last: 'Yesterday', days: 6, note: 'No changes' },
  ];
  const clock = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, TTS = 'speechSynthesis' in window;
  let listening = null, readAloud = false, sess, sent = null, booted = Date.now(), view = 'patient', ack = false, escalated = false, offset = 0;
  const now = () => new Date(Date.now() + offset);

  function newSession() { sess = Object.assign(VoiceEngine.createSession(), {}); sess.start(); }

  function bubble(m) { return `<div class="bub ${m.who}${m.urgent ? ' urgent' : ''}"><small>${m.who === 'ai' ? 'HowNow assistant' : 'You'}</small>${esc(m.text)}</div>`; }

  function patient() {
    if (listening) { try { listening.abort(); } catch (_) {} listening = null; }
    const el = $('#patient'), t = sess.state.transcript, last = t[t.length - 1], reviewing = last && last.review;
    if (sent) {
      el.innerHTML = head() + `<div class="log"><div class="bub ai"><small>HowNow assistant</small>Sent to your care team at ${clock(sent.at)}. Thank you.</div>
        ${sent.urgent.length ? `<div class="bub ai urgent"><small>Reminder</small>You were told to ${sent.urgent.some(u => u.startsWith('red:')) ? 'call 911' : 'call your care team now'}. If you have not yet, please do.</div>` : ''}
        <p class="hint">Your care team reviews check-ins ${esc(sess.cfg.hours)}. This app does not watch your answers in real time. For anything urgent, call the clinic.</p></div>
        <button class="btn secondary" id="again">Start another check-in</button>`;
      $('#again').onclick = () => { sent = null; ack = false; escalated = false; offset = 0; newSession(); render(); };
      return;
    }
    if (reviewing) {
      const es = sess.entries();
      el.innerHTML = head() + `<div class="log" style="max-height:none"><h1 class="title" style="margin:0">Check what I heard</h1><p class="hint" style="margin:0">Fix anything that is wrong. Nothing is sent until you press the button.</p>
        ${es.map(e => `<div class="entry"><div class="k"><b>${esc(e.label)}</b><small>${e.source === 'edited' ? 'You changed this' : e.source === 'asked' ? 'You answered' : 'From what you said'}${e.quote && e.source !== 'edited' ? `: “${esc(e.quote.slice(0, 70))}${e.quote.length > 70 ? '…' : ''}”` : ''}</small></div>${editor(e)}</div>`).join('') || '<p class="hint">Nothing recorded.</p>'}
        ${sess.flags().some(f => f.level === 'urgent') ? `<div class="msg alert" role="alert"><div>Please call your care team now: ${esc(sess.cfg.clinicLine)} (after hours ${esc(sess.cfg.afterHours)}). Sending this does not replace calling.</div></div>` : ''}</div>
        <button class="btn" id="send">Send to my care team</button>`;
      el.querySelectorAll('[data-k]').forEach(i => i.onchange = () => { const k = i.dataset.k, v = i.dataset.t === 'num' ? +i.value : i.dataset.t === 'bool' ? i.value === 'yes' : i.value; sess.edit(k, v); patient(); });
      $('#send').onclick = send; return;
    }
    el.innerHTML = head() + `<div class="log" id="log" aria-live="polite">${t.map(bubble).join('')}</div>
      <div class="chips" aria-label="Sample answers">${(t.length <= 1 ? SAMPLES : (sess.state.pending?.chips || []).map(a => [a, a])).map(([l, s]) => `<button class="chip" data-s="${esc(s)}">${esc(l)}</button>`).join('')}</div>
      <form class="say" id="form"><input id="txt" autocomplete="off" aria-label="Your answer" placeholder="Type, or tap an example above"><button class="btn" type="submit">Send</button></form>
      <div class="voice">${SR ? '<button class="btn secondary sm" id="mic" type="button" aria-pressed="false">🎤 Speak your answer</button>' : '<span class="how">Speaking is not supported in this browser. Typing works everywhere.</span>'}${TTS ? `<label class="how"><input type="checkbox" id="ra" ${readAloud ? 'checked' : ''}> Read questions aloud</label>` : ''}</div>
      <p class="how">Speaking uses your browser's own speech recognition. Some browsers send the audio to their speech service, so please say only made-up answers in this demo. The real app would use a vetted service under a signed agreement.</p>`;
    const log = $('#log'); log.scrollTop = log.scrollHeight;
    el.querySelectorAll('.chip').forEach(b => b.onclick = () => submit(b.dataset.s));
    if ($('#mic')) $('#mic').onclick = toggleMic;
    if ($('#ra')) $('#ra').onchange = e => { readAloud = e.target.checked; if (readAloud) speak(last && last.who === 'ai' ? last.text : ''); else speechSynthesis.cancel(); };
    if (readAloud && !reviewing) speak(last && last.who === 'ai' ? last.text : '');
    $('#form').onsubmit = e => { e.preventDefault(); const v = $('#txt').value.trim(); if (v) submit(v); };
  }
  // AI mode: the page asks /api/voice-chat (a preview-only server function that calls OpenRouter).
  // If it is missing, refuses, or fails, the scripted engine answers instead, so the demo always works.
  const ai = { on: false, needsCode: false, code: sessionStorage.getItem('demoCode') || '', model: '', busy: false, note: '' };
  const apiUrl = () => location.pathname.replace(/(platform|app)\/voice-demo\/.*$/, '') + 'api/voice-chat';
  fetch(apiUrl(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { if (j && j.enabled) { Object.assign(ai, { on: true, needsCode: j.needsCode, model: j.model }); patient(); } }).catch(() => {});
  async function askAI(text) {
    const s = sess.state, body = { messages: s.transcript.concat([{ who: 'patient', text }]).slice(-14), facts: s.facts, pending: s.pending ? { ask: s.pending.ask } : null };
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 16000);
    try {
      const r = await fetch(apiUrl(), { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', ...(ai.code ? { 'x-demo-code': ai.code } : {}) }, body: JSON.stringify(body) });
      if (r.status === 401) { ai.code = ''; sessionStorage.removeItem('demoCode'); ai.note = 'The access code was not accepted, so this answer used the scripted demo.'; return null; }
      if (!r.ok) { let d = null; try { d = await r.json(); } catch (_) {} ai.note = r.status === 429 ? 'The AI is rate limited right now, so this answer used the scripted demo.' : 'The AI did not answer, so this answer used the scripted demo.' + (d && d.status ? ' (AI service said ' + d.status + (d.detail ? ': ' + String(d.detail).slice(0, 160) : '') + ')' : d && d.error ? ' (' + d.error + ')' : ''); return null; }
      ai.note = ''; return (await r.json()).result || null;
    } catch (_) { ai.note = 'The AI did not answer in time, so this answer used the scripted demo.'; return null; } finally { clearTimeout(t); }
  }
  let lastSpoken = '';
  function speak(text) { if (!TTS || !readAloud || !text || text === lastSpoken) return; lastSpoken = text; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); }
  function toggleMic() {
    const b = $('#mic'); if (listening) { listening.stop(); return; }
    if (TTS) speechSynthesis.cancel();
    const r = new SR(); r.lang = 'en-US'; r.interimResults = true; r.continuous = false; listening = r; let finalText = '';
    b.setAttribute('aria-pressed', 'true'); b.textContent = '⏹ Listening… tap to stop';
    r.onresult = e => { let t = ''; for (const x of e.results) t += x[0].transcript; finalText = t; const i = $('#txt'); if (i) i.value = t; };
    r.onerror = e => { listening = null; toast2(e.error === 'not-allowed' ? 'Microphone permission was denied. You can type instead.' : 'Could not hear that. You can type instead.'); reset(); };
    r.onend = () => { listening = null; const t = finalText.trim(); reset(); if (t) { const i = $('#txt'); if (i) i.value = t; submit(t); } };
    try { r.start(); } catch (_) { listening = null; reset(); }
    function reset() { const m = $('#mic'); if (m) { m.setAttribute('aria-pressed', 'false'); m.textContent = '🎤 Speak your answer'; } }
  }
  const toast2 = m => { const l = $('#log'); if (l) l.insertAdjacentHTML('beforeend', `<div class="bub urgent" role="status">${esc(m)}</div>`); };
  const head = () => `<div class="ph-head">${MARK}<div><b>Daily check-in</b><div class="hint">Sample Cancer Clinic · <span class="tag ${ai.on ? '' : 'mute'}">${ai.on ? 'AI conversation' : 'Scripted demo'}</span></div></div></div>`;
  function editor(e) {
    if (['pain', 'nausea', 'fatigue', 'breath'].includes(e.key)) return `<input data-k="${e.key}" data-t="num" type="number" min="0" max="10" value="${e.value}" aria-label="${esc(e.label)}">`;
    if (e.key === 'temp') return `<input data-k="temp" data-t="num" type="number" step="0.1" value="${e.value}" aria-label="Temperature">`;
    if (e.key === 'fever' || e.key === 'chills') return `<select data-k="${e.key}" data-t="bool" aria-label="${esc(e.label)}"><option value="yes" ${e.value ? 'selected' : ''}>Yes</option><option value="no" ${!e.value ? 'selected' : ''}>No</option></select>`;
    if (e.key === 'other' || e.key === 'question') return `<span class="hint">${esc(e.text)}</span>`;
    return `<input data-k="${e.key}" type="text" value="${esc(e.value)}" aria-label="${esc(e.label)}" style="width:150px">`;
  }
  async function submit(text) {
    if (ai.busy) return;
    let result = null;
    if (ai.on) {
      if (ai.needsCode && !ai.code) { const c = window.prompt('Demo access code'); if (c) { ai.code = c.trim(); sessionStorage.setItem('demoCode', ai.code); } }
      if (!ai.needsCode || ai.code) {
        ai.busy = true; const log = $('#log'); if (log) { log.insertAdjacentHTML('beforeend', `<div class="bub patient">${esc(text)}</div><div class="bub ai" id="think" aria-live="polite">Listening…</div>`); log.scrollTop = log.scrollHeight; }
        const i = $('#txt'); if (i) i.value = '';
        result = await askAI(text); ai.busy = false;
      }
    }
    sess.say(text, result); render(); if (ai.note) toast2(ai.note);
  }
  function send() {
    sent = { at: now(), entries: sess.entries(), flags: sess.flags(), urgent: sess.state.urgent.slice(), transcript: sess.state.transcript.slice(), cfg: sess.cfg };
    ack = false; escalated = false; offset = 0; booted = Date.now(); render();
    $('#dot').classList.toggle('hidden', !sent.flags.length);
  }

  function care() {
    const el = $('#care'), me = sent, level = me ? (me.flags.some(f => f.level === 'urgent') ? 2 : me.flags.length ? 1 : 0) : -1;
    const rows = OTHERS.map(o => `<tr><td><b>${esc(o.name)}</b></td><td><span class="tag ${o.level ? 'caution' : ''}">${o.status}</span></td><td>${esc(o.last)}</td><td>${o.days}/7</td><td class="hide-sm">${esc(o.note)}</td></tr>`);
    if (me) rows.unshift(`<tr class="me go ${level === 2 ? 'urgent' : ''}"><td><b>Demo patient</b> <span class="tag mute">you</span></td><td><span class="tag ${level === 2 ? 'alert' : level ? 'caution' : ''}">${ack ? 'Acknowledged' : ['Stable', 'Needs attention', 'Urgent'][level]}</span></td><td>Just now</td><td>1/7</td><td class="hide-sm">${esc(me.flags[0]?.text || 'No flags')}</td></tr>`);
    el.className = 'pane care'; el.innerHTML = `<h1>Care team</h1><p class="sub">Sample practice view. Check-ins arrive sorted by what needs attention. Reviewed ${esc(sess.cfg.hours)}.</p>
      <table class="ptable"><thead><tr><th>Patient</th><th>Status</th><th>Last check-in</th><th>This week</th><th class="hide-sm">Latest</th></tr></thead><tbody>${rows.sort((a, b) => /urgent/.test(b) - /urgent/.test(a)).join('')}</tbody></table>
      ${me ? detail(me, level) : '<div class="card empty">Complete a check-in as the patient and send it. It will appear here.</div>'}`;
    const a = $('#ack'); if (a) a.onclick = () => { ack = true; care(); };
    const f = $('#ff'); if (f) f.onclick = () => { offset += 30 * 60000; escalated = true; care(); };
  }
  function detail(me, level) {
    const mins = Math.round((now() - me.at) / 60000), esc2 = level === 2 && !ack && (escalated || mins >= 30);
    return `<h2>Demo patient</h2>
      ${me.flags.length ? `<div class="msg ${level === 2 ? 'alert' : 'caution'}" role="alert"><div><b>${level === 2 ? 'Urgent' : 'Needs attention'}</b><ul style="margin:6px 0 0;padding-left:18px">${me.flags.map(f => `<li>${esc(f.text)}</li>`).join('')}</ul>
        ${me.urgent.length ? `<p class="note" style="color:inherit">The patient was told right away to ${me.urgent.some(u => u.startsWith('red:')) ? 'call 911' : 'call the clinic'}. That happened automatically, before anyone here saw it.</p>` : ''}</div></div>` : '<div class="msg ok"><div>No flags at this check-in.</div></div>'}
      ${level === 2 ? `<div class="card"><b>Escalation (simulated)</b><p class="hint" style="margin:6px 0">Unacknowledged urgent items go to a second person after ${30} minutes.</p>
        ${ack ? '<span class="tag">Acknowledged by you</span>' : esc2 ? `<div class="msg alert"><div>${mins >= 30 ? mins : 30} minutes with no acknowledgement. Sent to the on-call nurse (sample).</div></div><button class="btn inline" id="ack">Acknowledge</button>` : `<p class="hint">Waiting ${mins} min.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn inline sm" id="ack">Acknowledge</button><button class="btn inline sm secondary" id="ff">Skip ahead 30 min</button></div>`}</div>` : ''}
      <div class="two"><div class="card"><b>Structured answers</b>${me.entries.map(e => `<div class="entry" style="padding:8px 0"><div class="k"><b>${esc(e.label)}</b><small>${e.source === 'edited' ? 'edited by patient' : e.source === 'asked' ? 'answered a follow-up' : 'from free speech'}</small></div><b>${esc(e.text)}</b></div>`).join('')}</div>
      <div class="card"><b>In the patient’s words</b>${me.transcript.filter(m => m.who === 'patient').map(m => `<div class="quote">“${esc(m.text)}”</div>`).join('')}
        <p class="note">The assistant asked only the clinic’s approved questions. It gave no advice other than the clinic’s urgent-care instructions.</p></div></div>
      <h2>Timeline</h2><ul class="timeline"><li>${clock(me.at)} · Check-in received</li>${me.urgent.length ? `<li class="u">${clock(me.at)} · Patient told: ${me.urgent.some(u => u.startsWith('red:')) ? 'call 911' : 'call the clinic'}</li>` : ''}${ack ? `<li>${clock(now())} · Acknowledged</li>` : ''}</ul>`;
  }

  function setView(v) { view = v; $('#patient').classList.toggle('off', v !== 'patient'); $('#care').classList.toggle('off', v !== 'care'); $('#t-patient').setAttribute('aria-selected', v === 'patient'); $('#t-care').setAttribute('aria-selected', v === 'care'); if (v === 'care') $('#dot').classList.add('hidden'); }
  function render() { patient(); care(); setView(view); }
  $('#t-patient').onclick = () => setView('patient'); $('#t-care').onclick = () => setView('care');
  newSession(); render();
})();
