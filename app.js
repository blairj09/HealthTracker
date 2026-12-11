const $ = s => document.querySelector(s), app = $('#app');
const FATIGUE = [['😀', 'None'], ['🙂', 'Mild'], ['😐', 'Moderate'], ['😟', 'Heavy'], ['😫', 'Wiped']];
const state = { tab: 'checkin', range: 14, draft: null, entries: [], settings: {} };
const DEFAULTS = { sheetId: '', lastSync: 0, remind: false, perDay: 4, from: '09:00', to: '20:00', watch: false };

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = ts => new Date(ts).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); }

async function load() {
  state.entries = await DB.allEntries();
  for (const k in DEFAULTS) state.settings[k] = await DB.getSetting(k, DEFAULTS[k]);
}
const newDraft = () => ({ fatigue: null, fever: null, temp: '', hr: '', watch: null, onMeds: state.entries.length ? state.entries.at(-1).onMeds : true, note: '' });

// ---------- views ----------
function viewCheckin() {
  const d = state.draft ||= newDraft();
  const last = state.entries.at(-1);
  app.innerHTML = `<h1>How are you feeling?</h1>
  ${last ? `<p class="hint">Last check-in ${fmt(last.ts)}</p>` : ''}
  <div class="card"><p class="q">Fatigue right now</p>
    <div class="scale">${FATIGUE.map((f, i) => `<button data-fat="${i + 1}" class="${d.fatigue === i + 1 ? 'on' : ''}"><b>${f[0]}</b>${f[1]}</button>`).join('')}</div></div>
  <div class="card"><p class="q">Fever?</p>
    <div class="seg"><button data-fev="0" class="${d.fever === false ? 'on' : ''}">No</button><button data-fev="1" class="bad ${d.fever ? 'on' : ''}">Yes</button></div>
    ${d.fever ? `<label class="f" for="temp">Temperature °F, optional</label><input id="temp" type="number" inputmode="decimal" step="0.1" min="90" max="110" value="${esc(d.temp)}">` : ''}</div>
  <div class="card"><label class="q" for="hr">Heart rate <span class="hint">optional, from your watch</span></label><input id="hr" type="number" inputmode="numeric" min="30" max="220" placeholder="bpm" value="${esc(d.hr)}">
    ${Native.isNative ? `<p class="hint" id="wh">${watchHint(d)}</p><button class="ghost" id="fillw">${state.settings.watch ? 'Refresh from watch' : 'Use watch data'}</button>` : ''}</div>
  <div class="card"><button class="toggle" id="meds" role="switch" aria-checked="${d.onMeds}"><span><span><span class="q">Taking medication</span><span class="hint">${d.onMeds ? 'On meds' : 'Off meds (on a break)'}</span></span></span><span class="sw"></span></button></div>
  <div class="card"><label class="q" for="note">Note <span class="hint">optional</span></label><textarea id="note" rows="2" placeholder="Nausea, appetite, anything else…">${esc(d.note)}</textarea></div>
  <div class="save-bar"><button class="primary" id="save" ${d.fatigue && d.fever !== null ? '' : 'disabled'}>Save check-in</button></div>`;
  app.querySelectorAll('[data-fat]').forEach(b => b.onclick = () => { d.fatigue = +b.dataset.fat; viewCheckin(); });
  app.querySelectorAll('[data-fev]').forEach(b => b.onclick = () => { d.fever = b.dataset.fev === '1'; if (!d.fever) d.temp = ''; viewCheckin(); });
  $('#meds').onclick = () => { d.onMeds = !d.onMeds; viewCheckin(); };
  $('#hr').oninput = e => d.hr = e.target.value;
  $('#note').oninput = e => d.note = e.target.value;
  if ($('#temp')) $('#temp').oninput = e => d.temp = e.target.value;
  if ($('#fillw')) $('#fillw').onclick = () => fillFromWatch(true);
  if (Native.isNative && state.settings.watch && !d.watchTried) { d.watchTried = true; fillFromWatch(false); }
  $('#save').onclick = async () => {
    await DB.addEntry({ ts: Date.now(), fatigue: d.fatigue, fever: d.fever, temp: d.temp ? +d.temp : (d.watch?.tempF ?? null), hr: d.hr ? Math.round(+d.hr) : null, onMeds: d.onMeds, note: d.note.trim() });
    state.draft = null; await load(); toast('Saved ✓'); if (GSync.canAuto()) syncSheets(false); scheduleReminders(); show('trends');
  };
}

const ago = ts => { const m = Math.max(0, Math.round((Date.now() - ts) / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
function watchHint(d) {
  const w = d.watch;
  if (!w) return state.settings.watch ? 'Looking for recent watch data…' : 'Connect Health Connect in Settings to fill this from your Pixel Watch.';
  const bits = [];
  if (w.hr != null) bits.push(`${w.hr} bpm (${ago(w.hrAt)})`);
  if (w.tempF != null) bits.push(`${w.tempF}°F (${ago(w.tempAt)})`);
  return bits.length ? `Watch: ${bits.join(' · ')}` : 'No recent watch readings. Open the Fitbit app to sync, or type the number.';
}
async function fillFromWatch(manual) {
  const d = state.draft ||= newDraft();
  try {
    if (!state.settings.watch) { await Native.connectWatch(); state.settings.watch = true; await DB.setSetting('watch', true); }
    d.watch = await Native.latestWatch();
    if (d.watch.hr != null && (manual || d.hr === '')) d.hr = String(d.watch.hr);
  } catch (e) { d.watch = null; if (manual) toast(e.message); }
  if (state.tab === 'checkin') viewCheckin();
}

function viewTrends() {
  const days = byDay(state.entries), hrDays = days.filter(d => d.hr != null), streak = feverStreak(days), med = medStatus(state.entries);
  const recent = days.slice(-7), avg = recent.length ? (recent.reduce((a, d) => a + d.fatigue, 0) / recent.length).toFixed(1) : '–';
  app.innerHTML = `<h1>Trends</h1>
  <div class="tiles">
    <div class="tile ${streak >= 3 ? 'alert' : ''}"><div class="n">${streak} day${streak === 1 ? '' : 's'}</div><div class="l">${streak >= 3 ? 'Fever streak. Consider calling your care team' : 'Current fever streak'}</div></div>
    <div class="tile"><div class="n">${med ? (med.onMeds ? 'On' : 'Off') + ' · ' + med.days + 'd' : '–'}</div><div class="l">Medication status</div></div>
    <div class="tile"><div class="n">${avg}</div><div class="l">Avg fatigue, last 7 days (1–5)</div></div>
    <div class="tile"><div class="n">${recent.filter(d => d.fever).length}/${recent.length}</div><div class="l">Fever days, last 7</div></div>
    ${hrDays.length ? `<div class="tile"><div class="n">${Math.round(hrDays.slice(-7).reduce((a, d) => a + d.hr, 0) / hrDays.slice(-7).length)} bpm</div><div class="l">Avg heart rate, recent days</div></div>` : ''}
  </div>
  <div class="range">${[7, 14, 30, 90].map(r => `<button data-r="${r}" class="${state.range === r ? 'on' : ''}">${r}d</button>`).join('')}</div>
  <div class="card">${state.entries.length ? trendChart(state.entries, days, state.range) : '<p class="hint">No check-ins yet. Do your first one!</p>'}
  <div class="legend"><span><i style="background:var(--green)"></i>Fatigue, daily avg</span><span><i class="sq" style="background:var(--med)"></i>On meds</span><span><i style="background:var(--red)"></i>Fever day</span></div></div>
  ${hrDays.length ? `<div class="card"><p class="q">Heart rate <span class="hint">daily avg, bpm</span></p>${hrChart(hrDays, state.range)}</div>` : ''}`;
  app.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { state.range = +b.dataset.r; viewTrends(); });
}

function viewHistory() {
  app.innerHTML = `<h1>History</h1><div class="list">${[...state.entries].reverse().map(e => `<div class="row"><div><b class="when">${fmt(e.ts)}</b>
    <span class="pill fat">Fatigue ${e.fatigue}/5</span> ${e.fever ? `<span class="pill f">Fever${e.temp ? ' ' + e.temp + '°' : ''}</span>` : ''} ${e.hr ? `<span class="pill">${e.hr} bpm</span>` : ''} <span class="pill m">${e.onMeds ? 'On meds' : 'Off meds'}</span>
    ${e.note ? `<span class="hint note">${esc(e.note)}</span>` : ''}</div><button class="ghost danger" data-del="${e.id}" aria-label="Delete">✕</button></div>`).join('') || '<p class="hint">Nothing yet.</p>'}</div>`;
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (confirm('Delete this check-in?')) { await DB.deleteEntry(+b.dataset.del); await load(); viewHistory(); } });
}

function viewSettings() {
  const s = state.settings;
  app.innerHTML = `<h1>Settings</h1>
  <div class="card"><button class="toggle" id="rem" role="switch" aria-checked="${s.remind}"><span><span class="q" style="margin:0">Random check-in reminders</span><br><span class="hint">Random times each day, inside your window</span></span><span class="sw"></span></button>
    <label class="f">Check-ins per day</label><select id="per">${[2, 3, 4, 5, 6].map(n => `<option ${n === s.perDay ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label class="f">Between</label><div style="display:flex;gap:8px"><input id="from" type="time" value="${s.from}"><input id="to" type="time" value="${s.to}"></div>
    <p class="hint">${Native.isNative ? 'Android delivers these even when the app is closed. Times can drift a few minutes to save battery.' : 'Reminders fire while the app is open or recently used. For fully reliable background alerts install the Android app.'}</p></div>
  ${Native.isNative ? `<div class="card"><p class="q">Watch data</p><p class="hint" id="wst">Checking Health Connect…</p><button class="primary" id="wcon" style="min-height:52px;margin-bottom:10px" hidden>Connect Health Connect</button><button class="ghost" id="wset">Health Connect settings</button></div>` : ''}
  <div class="card"><p class="q">Your data</p><p class="hint">Stored only on this phone.</p>
    ${window.GOOGLE_CLIENT_ID && !Native.isNative ? `<button class="primary" id="gs" style="min-height:52px;margin-bottom:10px">${s.sheetId ? 'Sync to Google Sheets now' : 'Connect Google Sheets'}</button>
    <p class="hint">${s.sheetId ? `Last synced ${s.lastSync ? fmt(s.lastSync) : 'never'}. Open the sheet in Google Drive (“Health Check-Ins”) and share it with family from there.` : 'Creates a sheet in your Google Drive. The app can only see the sheet it creates.'}</p>` : ''}
    ${Native.isNative ? '<p class="hint">Google Sheets sync is not in the Android app yet. Use Share CSV to send data to family.</p>' : ''}<button class="ghost" id="share">Share CSV</button> <button class="ghost" id="csv">Export CSV</button> <button class="ghost" id="imp">Import CSV</button> <input id="file" type="file" accept=".csv" hidden></div>`;
  const save = async () => { for (const k in DEFAULTS) await DB.setSetting(k, s[k]); scheduleReminders(); };
  $('#rem').onclick = async () => {
    if (!s.remind && Native.isNative && !(await Native.notifPermission(true))) return toast('Notifications blocked. Allow them in Android settings.');
    if (!s.remind && !Native.isNative && 'Notification' in window && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return toast('Notifications blocked');
    s.remind = !s.remind; await save(); viewSettings();
  };
  $('#per').onchange = e => { s.perDay = +e.target.value; save(); };
  $('#from').onchange = e => { s.from = e.target.value; save(); };
  $('#to').onchange = e => { s.to = e.target.value; save(); };
  if (Native.isNative) Native.watchStatus().then(w => {
    const msg = { ready: `Connected. Heart rate${w.temp ? ' and temperature' : ''} come from your watch via Health Connect.`, 'needs-permission': 'Not connected yet. Allow heart rate and body temperature to fill check-ins from the watch.',
      unavailable: 'Health Connect is not available on this phone. Install “Health Connect by Android” from Google Play.', unsupported: 'Not available.' }[w.state];
    if (!$('#wst')) return;
    $('#wst').textContent = msg; $('#wcon').hidden = w.state === 'ready' || w.state === 'unsupported';
    if (w.state === 'ready' && !s.watch) { s.watch = true; DB.setSetting('watch', true); }
  });
  if ($('#wcon')) $('#wcon').onclick = async () => { try { await Native.connectWatch(); s.watch = true; await DB.setSetting('watch', true); toast('Connected ✓'); viewSettings(); } catch (e) { toast(e.message); } };
  if ($('#wset')) $('#wset').onclick = () => Native.openWatchSettings();
  if ($('#gs')) $('#gs').onclick = () => syncSheets(true).then(viewSettings);
  $('#share').onclick = async () => {
    if (Native.isNative) return Native.shareText('health-checkins.csv', toCSV(state.entries)).catch(e => /cancel/i.test(e.message) || toast(e.message));
    const f = new File([toCSV(state.entries)], 'health-checkins.csv', { type: 'text/csv' });
    if (navigator.canShare?.({ files: [f] })) navigator.share({ files: [f], title: 'Health check-ins' }).catch(() => {}); else toast('Sharing not supported; use Export');
  };
  $('#csv').onclick = () => { if (Native.isNative) return $('#share').click(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toCSV(state.entries)], { type: 'text/csv' })); a.download = 'health-checkins.csv'; a.click(); };
  $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    const [head, ...lines] = (await e.target.files[0].text()).trim().split('\n'); let n = 0;
    const hasHr = head.includes('hr_bpm'), noteAt = hasHr ? 6 : 5;
    for (const l of lines) {
      const c = l.split(','), ts = Date.parse(c[0]); if (!ts || !+c[1]) continue;
      await DB.addEntry({ ts, fatigue: +c[1], fever: c[2] === '1', temp: c[3] ? +c[3] : null, onMeds: c[4] === '1', hr: hasHr && c[5] ? +c[5] : null, note: (c.slice(noteAt).join(',') || '').replace(/^"|"$/g, '').replace(/""/g, '"') }); n++;
    }
    await load(); toast(`Imported ${n}`);
  };
}

// ---------- google sheets ----------
async function syncSheets(interactive) {
  if (!window.GOOGLE_CLIENT_ID || (!interactive && !state.settings.sheetId)) return;
  try {
    const id = await GSync.sync(state.entries, state.settings.sheetId, interactive);
    state.settings.sheetId = id; state.settings.lastSync = Date.now();
    await DB.setSetting('sheetId', id); await DB.setSetting('lastSync', state.settings.lastSync);
    if (interactive) toast('Synced to Google Sheets ✓');
  } catch (e) { if (interactive) toast(e.message); }
}

// ---------- reminders ----------
let timers = [];
function plannedTimes(today = startOfDay(Date.now())) {
  const s = state.settings;
  const [fh, fm] = s.from.split(':').map(Number), [th, tm] = s.to.split(':').map(Number);
  const a = today + (fh * 60 + fm) * 6e4, b = today + (th * 60 + tm) * 6e4;
  if (b <= a) return [];
  // Seeded by the date so a day's times stay stable across re-plans, but every day differs.
  // Times are uniformly random inside the window, kept at least `gap` apart (retry, then fall back to even spacing).
  let seed = [...dayKey(today)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const n = s.perDay, gap = Math.min(45 * 6e4, (b - a) / (n * 2));
  for (let tries = 0; tries < 200; tries++) {
    const ts = Array.from({ length: n }, () => Math.round(a + rnd() * (b - a))).sort((x, y) => x - y);
    if (ts.every((t, i) => i === 0 || t - ts[i - 1] >= gap)) return ts;
  }
  const seg = (b - a) / n;
  return Array.from({ length: n }, (_, i) => Math.round(a + seg * (i + 0.5)));
}
async function notify() {
  const reg = await navigator.serviceWorker?.ready;
  const opts = { body: 'Tap to log how you’re feeling.', icon: 'icons/icon-192.png', tag: 'checkin', renotify: true };
  if (reg && Notification.permission === 'granted') reg.showNotification('Time for a quick check-in', opts);
}
function scheduleReminders() {
  timers.forEach(clearTimeout); timers = [];
  if (Native.isNative) return scheduleNativeReminders();
  if (!state.settings.remind) return;
  const last = state.entries.at(-1)?.ts ?? 0, now = Date.now();
  plannedTimes().forEach(t => {
    if (t > now) timers.push(setTimeout(notify, t - now));
    else if (now - t < 36e5 && last < t && t > (scheduleReminders.fired ||= 0)) { scheduleReminders.fired = t; notify(); } // missed within the last hour
  });
}

// Android app: real scheduled notifications for the next 7 days (re-planned on every open and save).
function scheduleNativeReminders() {
  const day = 864e5, today = startOfDay(Date.now()), now = Date.now();
  const times = state.settings.remind ? [0, 1, 2, 3, 4, 5, 6].flatMap(i => plannedTimes(today + i * day)).filter(t => t > now + 6e4) : [];
  return Native.scheduleReminders(times).catch(() => {});
}

// ---------- shell ----------
const views = { checkin: viewCheckin, trends: viewTrends, history: viewHistory, settings: viewSettings };
function show(tab) {
  state.tab = tab;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  views[tab](); scrollTo(0, 0);
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleReminders(); });
(async () => {
  await load(); show(new URLSearchParams(location.search).get('tab') || 'checkin'); scheduleReminders();
  if (!Native.isNative && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
