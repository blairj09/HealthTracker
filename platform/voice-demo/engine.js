// Simulated check-in conversation for the voice demo. No AI model, no network, no audio.
// It stands in for the real design: a model understands what the patient says, but the questions it may
// ask and the urgent-care rules are written by the clinic and run as plain code (this file).
(function (root) {
  const DEFAULT_CONFIG = { feverF: 100.4, clinicLine: '(801) 555-0100', afterHours: 'the after-hours nurse line, (801) 555-0111', hours: 'weekdays 8 to 5', sample: true };

  const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const lower = s => String(s || '').toLowerCase().replace(/[’]/g, "'");
  const yes = t => /\b(yes|yeah|yep|yup|i do|i have|i did|a little|some|sure)\b/.test(t) && !/\b(no|not)\b/.test(t);
  const no = t => /\b(no|nope|nothing|none|not really|haven't|have not|didn't|did not|don't|do not)\b/.test(t);

  // Whole-number answer on a 0 to 10 scale, from "a 6", "six out of ten", or a bare number.
  function scale(t, words) {
    let m = t.match(/\b(10|[0-9])\s*(?:\/|out of)\s*10\b/) || t.match(/\b(?:a|an|about|around|like|is|at)\s+(10|[0-9])\b(?!\.\d)/);
    if (m) return +m[1];
    m = t.match(new RegExp('\\b(' + Object.keys(NUMW).join('|') + ')\\s*(?:/|out of)\\s*(?:10|ten)\\b'));
    if (m) return NUMW[m[1]];
    if (/^\s*(10|[0-9])\s*[.!]?\s*$/.test(t)) return +t.trim().replace(/[.!]/g, '');
    // Descriptive words are never turned into a score. Only an explicit "none" counts as 0.
    if (words) for (const [re, v] of words) if (v === 0 && re.test(t)) return 0;
    return null;
  }
  const TIRED = [[/wiped out|exhausted|can'?t get out of bed|no energy/, 9], [/very tired|really tired|so tired|worn out/, 7], [/a little tired|bit tired|slightly tired|a bit tired/, 3], [/not tired|(?:feel|feeling) (?:good|great|fine)|full of energy/, 1], [/tired|fatigue/, 5]];
  const NAUSEA = [[/throwing up|threw up|vomit|can'?t keep/, 8], [/very nauseous|really nauseous|so sick to my stomach/, 7], [/queasy|a little nauseous|bit nauseous|slightly nauseous/, 3], [/no nausea|not nauseous|not sick to my stomach/, 0], [/nauseous|nausea|sick to my stomach/, 5]];
  const PAIN = [[/no pain|pain.?free|not in pain|don'?t have (?:any )?pain/, 0], [/severe pain|terrible pain|worst pain|unbearable/, 9], [/bad pain|a lot of pain|really hurts|hurts a lot/, 7], [/little (?:sore|pain)|bit sore|mild pain|slight pain|achy|aching/, 3], [/\bpain\b|hurts|sore/, 5]];
  const BREATH = [[/can'?t (?:catch my )?breath|gasping|struggling to breathe/, 9], [/short of breath|out of breath|winded|hard to breathe|breathless/, 6], [/breathing (?:is )?(?:fine|ok|okay|normal)|no (?:trouble|problem) breathing|not short of breath/, 0]];

  function duration(t) {
    const m = t.match(/since (?:this morning|last night|yesterday|[a-z0-9: ]{2,14}?)(?=[,.!?]|$| and | but )/) || t.match(/for (?:about |around |almost |over )?(?:a |an |the (?:last|past) )?(?:\w+ )?(?:hours?|days?|weeks?)/) ||
      t.match(/\b(?:this morning|last night|yesterday|tonight|today)\b/) || t.match(/\b\w+ (?:hours?|days?) ago\b/) || t.match(/\ball (?:day|night)\b/);
    return m ? m[0].replace(/^for /, '').trim() : null;
  }
  // A reading counts as a temperature unless it sits next to another measurement (heart rate, pulse, weight, a dose).
  function temperature(t) {
    const re = /\b(9[5-9]|10[0-9])(?:\.(\d))?\b\s*(?:degrees|°|f\b)?/g; let m;
    while ((m = re.exec(t))) {
      const v = +(m[1] + (m[2] ? '.' + m[2] : '')); if (v < 95 || v > 109) continue;
      const before = t.slice(Math.max(0, m.index - 28), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 12);
      if (/heart ?rate|pulse|bpm|beats|oxygen|o2|sat(?:uration|s)?|weigh|blood pressure|\bbp\b|sugar|glucose|systolic|diastolic/.test(before)) continue;
      if (/^\s*(?:bpm|beats|mg|mcg|ml|lbs?|pounds?|%|percent|mmhg|mm|units?|pounds)/.test(after)) continue;
      return v;
    }
    return null;
  }
  const OTHER = [['cough', /\bcough/], ['sore throat', /sore throat/], ['diarrhea', /diarrh/], ['vomiting', /vomit|throwing up|threw up/], ['chills', /chills|shiver/], ['dizziness', /dizz|lightheaded/], ['mouth sores', /mouth sore|sores in my mouth/], ['rash', /\brash\b/], ['body aches', /body aches?|aches all over/], ['burning when urinating', /burning.*(?:urin|pee)/], ['headache', /headache/]];
  const RED = [
    ['chest pain', /chest (?:pain|pressure|tightness|discomfort)|(?:pain|pressure|tightness|discomfort|squeezing|crushing|heaviness) (?:in|on|across) (?:my |the )?chest|chest (?:is |feels |feel |has been |keeps |was )?(?:hurt\w*|tight|heavy|aching|burning|squeez\w*|crush\w*)|my chest hurts|elephant (?:is )?sitting on/],
    ['trouble breathing', /can'?t breathe|cannot breathe|(?:don'?t|do not) think i can breathe|(?:not|un)able to breathe|can'?t seem to breathe|can'?t catch my breath|cannot catch my breath|can'?t get (?:enough )?air|struggling to breathe|gasping|trouble breathing|difficulty breathing|hard to breathe at rest|short of breath at rest|breathless at rest/],
    ['fainting', /faint\w*|passed out|blacked out|collapsed|lost consciousness|pass out/],
    ['bleeding', /won'?t stop bleeding|bleeding (?:a lot|heavily|badly)|soaked (?:through )?(?:\w+ )?(?:pads?|towels?|bandages?)|coughing up blood|(?:vomiting|throwing up|vomited|threw up) blood|blood in (?:my )?(?:stool|urine)|black (?:tarry )?stools?/],
    ['confusion', /confused|disoriented|can'?t think straight|not making sense|(?:don'?t|do not|doesn'?t|does not) know (?:what day|where (?:i am|he is)|what year|who)|keep asking the same|asking the same (?:thing|question)|can'?t remember (?:where|what day)/],
  ];
  // Words that mean "no" directly before a symptom, and clause breaks that end a negation. When unsure, escalate.
  // A denial counts only when a clear negator sits right before the symptom ("no chest pain", "haven't had any chest pain").
  // Anything vaguer ("never had it like this", "not just", "could not stop", "no relief from", "not sure if") escalates.
  const FILLER = '(?:(?:any|new|more|current|recent|real|much|significant|other|further|sudden)\\s+){0,2}';
  const NEGATOR = new RegExp('\\b(?:no|without|denies|denied|denying|not having|not had|not have|haven\'?t had|hasn\'?t had|haven\'?t been having|don\'?t have|doesn\'?t have|didn\'?t have|do not have|does not have|did not have)\\s+' + FILLER + '$');
  const RELPAT = /\b(?:mother|father|mom|dad|wife|husband|sister|brother|friend|neighbou?r|son|daughter|grandmother|grandfather|uncle|aunt|coworker)\s+(?:had|has|got|gets|suffered(?: from)?|developed)\s+(?:a |some |severe |bad )?$/;
  const SELFREF = /\b(?:i|i'?m|i'?ve|me|myself)\b|my chest|my heart/;
  const STILLREAL = /^\s*(?:like (?:this|that|before)|that (?:won'?t|doesn'?t|will not|does not)|which (?:won'?t|doesn'?t))/;
  const clauses = t => t.split(/[.;!?,]|\b(?:but|however|although|though|except|and|then|also)\b/).map(c => c.trim()).filter(Boolean);
  // True when the match at `idx` (length `len`) in one clause is clearly denied or clearly about someone else.
  function ruledOut(clause, idx, len) {
    const pre = clause.slice(0, idx), post = clause.slice(idx + (len || 0));
    if (STILLREAL.test(post)) return false;
    if (NEGATOR.test(pre)) return true;
    // "no chest pain or trouble breathing": the denial carries across "or" / "nor" over one short item.
    let carry = pre.replace(/\s+(?:or|nor)\s+$/, ' ');
    if (carry !== pre) { const w = carry.trim().split(/\s+/); for (let n = 1; n <= 4 && n < w.length; n++) if (NEGATOR.test(w.slice(0, w.length - n).join(' ') + ' ')) return true; }
    return RELPAT.test(pre) && !SELFREF.test(clause);
  }
  function redHits(t) {
    const hits = [];
    for (const c of clauses(t)) for (const [n, re] of RED) { const m = re.exec(c); if (m && !ruledOut(c, m.index, m[0].length) && !hits.includes(n)) hits.push(n); }
    return hits;
  }
  // A term the model copied from the patient's words is kept unless every place it appears is denied or about someone else.
  function modelTermStands(t, term) {
    let found = false;
    for (const c of clauses(t)) { const i = c.indexOf(term); if (i >= 0) { found = true; if (!ruledOut(c, i, term.length)) return true; } }
    return !found;
  }

  // Pull everything we can from one thing the patient said. `pending` is the question we just asked.
  function extract(text, pending) {
    const t = lower(text), out = { found: {}, other: [], red: [], quote: String(text).trim() };
    const set = (k, v) => { if (v != null && v !== '') out.found[k] = v; };
    const temp = temperature(t); if (temp != null) { set('temp', temp); set('fever', true); }
    if (/\bfever\b|feverish|running a temp|\bchills\b/.test(t) && !/no fever|no chills|don'?t have a fever|haven'?t had a fever|not feverish|without a fever/.test(t)) set('fever', true);
    if (/no fever|don'?t have a fever|haven'?t had a fever|not feverish|without a fever/.test(t)) set('fever', false);
    if (/\bchills\b|shiver/.test(t) && !/no chills/.test(t)) set('chills', true);
    if (/no chills/.test(t)) set('chills', false);
    const pain = scale(t, PAIN.concat([])), key = pending && pending.key;
    const num = key && ['pain', 'nausea', 'fatigue', 'breath'].includes(key) ? scale(t, { pain: PAIN, nausea: NAUSEA, fatigue: TIRED, breath: BREATH }[key]) : null;
    if (num != null) set(key, num);
    if (/pain|hurts|sore\b/.test(t) && pending?.key !== 'pain') { const v = scale(t, PAIN); if (v != null) set('pain', v); }
    for (const [k, words] of [['nausea', NAUSEA], ['fatigue', TIRED], ['breath', BREATH]]) if (k !== key) { for (const [re, v] of words) if (v === 0 && re.test(t)) { set(k, v); break; } }
    if (pain != null && key !== 'pain' && /pain|hurt|sore/.test(t)) set('pain', pain);
    const d = duration(t); if (d && (key === 'onset' || out.found.fever || /fever|chills|temp/.test(t))) set('onset', d);
    if (/\b(ate|eating|eat)\b.*\b(fine|ok|okay|normal|well)\b|appetite is (?:good|fine)|eating (?:fine|well|normally)/.test(t)) set('intake', 'eating normally');
    else if (/can'?t eat|not eating|no appetite|haven'?t eaten|barely eat(?:ing)?|hardly eat(?:ing)?|barely drink|can'?t keep (?:food|anything|fluids)/.test(t)) set('intake', 'eating or drinking much less');
    else if (/lost my appetite|not hungry/.test(t)) set('intake', 'appetite down');
    if (/\b(took|taken|had) (?:some )?(tylenol|acetaminophen|ibuprofen|advil|aspirin|motrin)/.test(t) || (pending?.key === 'meds' && /(tylenol|acetaminophen|ibuprofen|advil|aspirin|motrin)/.test(t) && !/\b(no|not|haven't)\b/.test(t))) set('meds', (t.match(/(tylenol|acetaminophen|ibuprofen|advil|aspirin|motrin)/)[1]));
    for (const [n, re] of OTHER) if (re.test(t)) out.other.push(n);
    const vm = t.match(/(?:threw up|throwing up|vomit\w*)(?: (once|twice|three times|\w+ times))?/);
    if (vm) { out.other = out.other.filter(o => o !== 'vomiting'); out.other.push(vm[1] ? 'vomiting ' + vm[1] : 'vomiting'); }
    for (const [k, name, re] of [['nausea', 'nausea', /nause|queasy|sick to my stomach/], ['fatigue', 'tiredness', /exhausted|wiped out|\btired\b|worn out|fatigue|no energy|can'?t get out of bed/], ['breath', 'short of breath', /short of breath|out of breath|winded|hard to breathe|breathless/]]) if (re.test(t) && out.found[k] !== 0 && !/\bno (?:nausea|fatigue)|not (?:nauseous|tired|short of breath)/.test(t)) out.other.push(name);
    out.red.push(...redHits(t));
    if (pending) {
      if (pending.type === 'yesno' && !(pending.key in out.found)) { if (no(t)) set(pending.key, false); else if (yes(t) || /^\s*(ok|okay)\b/.test(t)) set(pending.key, true); }
      if (pending.key === 'otherAsk') { if (no(t) && !out.other.length) out.noOther = true; }
      if (pending.key === 'intake' && !out.found.intake) { if (no(t)) set('intake', 'eating or drinking much less'); else if (yes(t) || /^\s*(ok|okay)\b/.test(t)) set('intake', 'eating normally'); }
      if (pending.key === 'meds' && !out.found.meds) { if (no(t)) set('meds', 'none'); }
      if (pending.key === 'onset' && !out.found.onset && t.trim().length < 40 && /\w/.test(t) && !no(t)) set('onset', t.trim().replace(/[.!]$/, ''));
      if (pending.key === 'temp' && out.found.temp == null && /don'?t know|not sure|haven'?t (?:checked|taken)|no thermometer/.test(t)) set('temp_unknown', true);
    }
    return out;
  }

  // Turn a model's JSON into the same shape extract() returns. Only known fields, checked ranges, short strings.
  const str = (v, n = 60) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null;
  const int10 = v => Number.isInteger(v) && v >= 0 && v <= 10 ? v : null;
  const BAD_ACK = /\d|\b(should|must|take|dose|mg|diagnos|likely|probably|nothing to worry|don't worry|safe)\b/i;
  function normalizeAI(r) {
    if (!r || typeof r !== 'object') return null;
    const found = {}, set = (k, v) => { if (v != null) found[k] = v; };
    if (typeof r.fever === 'boolean') set('fever', r.fever);
    if (typeof r.temp_f === 'number' && r.temp_f >= 95 && r.temp_f <= 109) { set('temp', Math.round(r.temp_f * 10) / 10); set('fever', true); }
    set('onset', str(r.onset)); if (typeof r.chills === 'boolean') set('chills', r.chills); set('meds', str(r.meds));
    for (const k of ['pain', 'nausea', 'fatigue', 'breath']) set(k, int10(r[k]));
    set('intake', str(r.intake, 80));
    const list = a => Array.isArray(a) ? a.map(x => str(x, 40)).filter(Boolean).slice(0, 6) : [];
    const ack = str(r.ack, 140);
    return { found, other: list(r.other_symptoms).map(x => x.toLowerCase()), red: list(r.emergency_terms), question: str(r.patient_question, 200), ack: ack && !BAD_ACK.test(ack) ? ack : null };
  }

  // Scripted acknowledgement: repeat back what was understood, with no advice.
  const heard = x => {
    const bits = [];
    for (const k of ['temp', 'pain', 'nausea', 'fatigue', 'breath']) if (x.found[k] != null) bits.push(LABEL[k].toLowerCase() + ' ' + fmt(k, x.found[k]));
    if (x.found.intake && /less/.test(x.found.intake)) bits.push('eating or drinking less');
    for (const o of x.other) bits.push(o);
    return bits.length ? 'Thank you. I noted ' + bits.slice(0, 5).join(', ') + '. ' : 'Thank you. ';
  };
  const LABEL = { fever: 'Fever or chills', temp: 'Temperature', onset: 'Started', chills: 'Chills', meds: 'Fever medicine taken', pain: 'Pain', nausea: 'Nausea', fatigue: 'Tiredness', breath: 'Shortness of breath', intake: 'Eating and drinking' };
  const fmt = (k, v) => k === 'fever' || k === 'chills' ? (v ? 'Yes' : 'No') : k === 'temp' ? v.toFixed(1) + ' °F' : ['pain', 'nausea', 'fatigue', 'breath'].includes(k) ? v + ' of 10' : String(v);

  // Questions in the order the clinic wants them. `when` decides whether each is needed.
  const STEPS = [
    { key: 'fever', chips: ['Yes','No'], type: 'yesno', ask: 'Have you had a fever or chills today?', when: f => f.fever == null },
    { key: 'temp', chips: ['101.3','99.5','I have not checked'], ask: 'What was your temperature? If you have not checked, a quick check now would help.', when: f => f.fever === true && f.temp == null && !f.temp_unknown },
    { key: 'onset', chips: ['This morning','Since yesterday','2 days'], ask: 'When did the fever start?', when: f => f.fever === true && f.onset == null },
    { key: 'chills', chips: ['Yes','No'], type: 'yesno', ask: 'Any shaking chills with it?', when: f => f.fever === true && f.chills == null },
    { key: 'otherAsk', chips: ['A cough','Nothing else'], ask: 'Anything else along with it, like a cough, sore throat, diarrhea, or burning when you urinate?', when: (f, s) => f.fever === true && !s.otherAsked },
    { key: 'meds', chips: ['Tylenol','Nothing yet'], ask: 'Have you taken anything for it, like Tylenol? Please check with the clinic before taking any.', when: f => f.fever === true && f.meds == null },
    { key: 'pain', chips: ['2','5','8'], ask: 'How much pain do you have right now, from 0 to 10?', when: f => f.pain == null },
    { key: 'nausea', chips: ['0','4','8'], ask: 'How is your stomach, from 0 for fine to 10 for the worst?', when: f => f.nausea == null },
    { key: 'fatigue', chips: ['2','5','8'], ask: 'And how tired are you, from 0 to 10?', when: f => f.fatigue == null },
    { key: 'breath', chips: ['0','3','9'], ask: 'How is your breathing, from 0 for normal to 10 for very short of breath?', when: f => f.breath == null },
    { key: 'intake', chips: ['Yes','Not really'], ask: 'Are you able to eat and drink as usual?', when: f => f.intake == null, parseText: true },
  ];

  function createSession(config = {}) {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    const s = { facts: {}, source: {}, said: {}, other: [], transcript: [], pending: null, otherAsked: false, urgent: [], done: false, flags: [] };
    const add = (who, text, extra = {}) => { const m = { who, text, ...extra }; s.transcript.push(m); return m; };

    function urgentFor() {
      const out = [], f = s.facts;
      for (const r of s.redSeen || []) if (!s.urgent.includes('red:' + r)) { s.urgent.push('red:' + r); out.push({ kind: 'emergency', reason: r }); }
      if (f.temp != null && f.temp >= cfg.feverF && !s.urgent.includes('fever')) { s.urgent.push('fever'); out.push({ kind: 'call', reason: `temperature of ${f.temp.toFixed(1)} °F` }); }
      if (f.breath != null && f.breath >= 8 && !s.urgent.includes('breath')) { s.urgent.push('breath'); out.push({ kind: 'emergency', reason: 'severe shortness of breath' }); }
      return out;
    }
    const urgentText = u => u.kind === 'emergency'
      ? `Because of the ${u.reason} you described, please call 911 now. Do not wait for the clinic. I am recording this for your care team.`
      : `A ${u.reason} during treatment needs a call to your care team right away. Please call ${cfg.clinicLine} now. If the clinic is closed (${cfg.hours}), call ${cfg.afterHours}. I am marking this as urgent for them.`;

    function next() {
      const step = STEPS.find(st => st.when(s.facts, s));
      if (!step) { s.pending = null; s.done = true; return null; }
      s.pending = step; return step;
    }

    function start() {
      const m = add('ai', 'Hello, this is your daily check-in for Sample Cancer Clinic. I am an automated assistant, not a nurse or doctor. Tell me in your own words how you are feeling today. You can talk or type, and you will be able to fix anything before it is sent.');
      return { replies: [m], urgent: [] };
    }

    function say(text, aiResult) {
      add('patient', text);
      const x = extract(text, s.pending), f = s.facts, urgentNow = [], ai = normalizeAI(aiResult);
      if (ai) {
        // The model may add or refine what the patient reported. Emergency words from either source count.
        // A score or temperature from the model counts only if the patient actually said that number.
        const low = lower(text), said = v => new RegExp('\\b' + v + '\\b').test(low) || Object.keys(NUMW).some(w => NUMW[w] === v && new RegExp('\\b' + w + '\\b').test(low));
        for (const k of ['pain', 'nausea', 'fatigue', 'breath']) if (k in ai.found && x.found[k] == null && !said(ai.found[k])) delete ai.found[k];
        if ('temp' in ai.found && x.found.temp == null && !(said(Math.floor(ai.found.temp)) && /temp|thermometer|fever|degree|°|\bf\b/.test(low))) { delete ai.found.temp; if (x.found.fever == null) delete ai.found.fever; }
        Object.assign(x.found, ai.found); for (const o of ai.other) if (!x.other.includes(o)) x.other.push(o);
        ai.red = ai.red.filter(term => modelTermStands(low, term.toLowerCase()));
        if (ai.red.length) x.red = x.red.concat(ai.red.map(r => r.toLowerCase())).filter((v, i, a) => a.indexOf(v) === i);
        if (ai.question) { s.questions = (s.questions || []).concat(ai.question); }
      }
      for (const [k, v] of Object.entries(x.found)) { if (f[k] == null || s.pending?.key === k || ['temp', 'fever', 'chills'].includes(k)) { f[k] = v; s.source[k] = s.pending?.key === k ? 'asked' : 'said'; s.said[k] = x.quote; } }
      if (x.other.length) for (const o of x.other) if (!s.other.includes(o)) s.other.push(o);
      if (s.pending?.key === 'otherAsk') s.otherAsked = true;
      if (x.found.fever === false) for (const k of ['temp', 'onset', 'chills', 'meds']) delete f[k];
      s.redSeen = x.red; urgentNow.push(...urgentFor());
      const replies = [];
      for (const u of urgentNow) replies.push(add('ai', urgentText(u), { urgent: u.kind }));
      const step = next(), lead = ai && ai.question ? "I can't give medical advice, but I will pass your question to your care team. " : (ai && ai.ack ? ai.ack + ' ' : (s.pending && !replies.length && Object.keys(x.found).length ? heard(x) : ''));
      if (step) replies.push(add('ai', lead + step.ask));
      else replies.push(add('ai', 'Thank you. Here is what I have. Please check it, fix anything that is wrong, and then send it to your care team.', { review: true }));
      return { replies, urgent: urgentNow };
    }

    function entries() {
      const out = [];
      for (const k of ['fever', 'temp', 'onset', 'chills', 'meds', 'pain', 'nausea', 'fatigue', 'breath', 'intake']) if (s.facts[k] != null) out.push({ key: k, label: LABEL[k], value: s.facts[k], text: fmt(k, s.facts[k]), source: s.source[k] || 'said', quote: s.said[k] });
      if ((s.questions || []).length) out.push({ key: 'question', label: 'Question for the care team', value: s.questions.slice(), text: s.questions.join(' / '), source: 'said' });
      if (s.other.length) out.push({ key: 'other', label: 'Also mentioned', value: s.other.slice(), text: s.other.join(', '), source: 'said' });
      return out;
    }
    // Flags come from the clinic's thresholds, not from the model.
    function flags() {
      const f = s.facts, out = [];
      if (f.temp != null && f.temp >= cfg.feverF) out.push({ level: 'urgent', text: `Temperature ${f.temp.toFixed(1)} °F, at or above ${cfg.feverF}` });
      else if (f.fever === true) out.push({ level: 'watch', text: 'Reports fever or chills' + (f.temp == null ? ', no reading' : '') });
      if (s.urgent.some(u => u.startsWith('red:'))) out.push({ level: 'urgent', text: 'Told to call 911: ' + s.urgent.filter(u => u.startsWith('red:')).map(u => u.slice(4)).join(', ') });
      if (f.breath != null && f.breath >= 8) out.push({ level: 'urgent', text: `Shortness of breath ${f.breath} of 10` });
      if (f.pain != null && f.pain >= 7) out.push({ level: 'watch', text: `Pain ${f.pain} of 10` });
      if (f.nausea != null && f.nausea >= 7) out.push({ level: 'watch', text: `Nausea ${f.nausea} of 10` });
      if (f.fatigue != null && f.fatigue >= 8) out.push({ level: 'watch', text: `Tiredness ${f.fatigue} of 10` });
      if ((s.questions || []).length) out.push({ level: 'watch', text: 'Patient asked: ' + s.questions[0].slice(0, 80) });
      if (f.intake && /less/.test(f.intake)) out.push({ level: 'watch', text: 'Eating or drinking much less' });
      return out;
    }
    function edit(key, value) { s.facts[key] = value; s.source[key] = 'edited'; }
    return { cfg, state: s, start, say, entries, flags, edit, get done() { return s.done; } };
  }

  const api = { DEFAULT_CONFIG, createSession, extract, normalizeAI, STEPS, LABEL, fmt };
  if (typeof module !== 'undefined') module.exports = api; else root.VoiceEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
