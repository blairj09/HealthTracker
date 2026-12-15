// Starter instruments a clinician can copy into a practice and edit. Wording is plain-language and
// original to this app unless noted; a clinician should confirm any validated instrument they rely on
// (e.g. PHQ-2 is free to use; ESAS and PRO-CTCAE have their own terms) before using it clinically.
(function (root) {
  const faces = ['😀', '🙂', '😐', '😟', '😫'];
  const scale10 = (id, prompt, extra = {}) => ({ id, short: {"fatigue": "Tiredness", "pain": "Pain", "fever": "Fever", "temp": "Temperature", "tired": "Tiredness", "nausea": "Nausea", "appetite": "Appetite loss", "breath": "Breathlessness", "anxiety": "Anxiety", "meds": "Treatment", "phq1": "Low interest", "phq2": "Feeling down", "hr": "Heart rate"}[id], type: 'scale10', prompt, lowLabel: 'None', highLabel: 'Worst', ...extra });
  const LIBRARY = [
    { key: 'daily', title: 'Daily check-in', blurb: 'Fatigue, pain, fever and a note. About 15 seconds.', cadence: { perDay: 1 }, questions: [
      { id: 'fatigue', short: 'Tiredness', type: 'scale5', prompt: 'How tired do you feel right now?', emoji: true, labels: ['Not at all', 'A little', 'Some', 'Very', 'Wiped out'], alertAt: 5 },
      scale10('pain', 'How much pain do you have?', { alertAt: 7 }),
      { id: 'fever', short: 'Fever', type: 'yesno', prompt: 'Do you have a fever?', alertAt: true },
      { id: 'temp', short: 'Temperature', type: 'number', prompt: 'Temperature', unit: '°F', min: 90, max: 110, step: 0.1, def: 98.6, normal: [95, 102], optional: true, source: 'device', showIf: { id: 'fever', eq: true } },
    ] },
    { key: 'oncology', title: 'Symptoms while on treatment', blurb: 'Common treatment side effects on a 0 to 10 scale, in the style of ESAS.', cadence: { perDay: 1 }, questions: [
      scale10('tired', 'How tired are you today?', { alertAt: 8 }), scale10('nausea', 'How nauseous do you feel?', { alertAt: 7 }), scale10('pain', 'How much pain do you have?', { alertAt: 7 }),
      scale10('appetite', 'How much have you lost your appetite?', { alertAt: 8 }), scale10('breath', 'How short of breath are you?', { alertAt: 6 }),
      scale10('anxiety', 'How anxious do you feel?', { alertAt: 8 }),
      { id: 'fever', short: 'Fever', type: 'yesno', prompt: 'Any fever or chills today?', alertAt: true },
      { id: 'meds', short: 'Treatment', type: 'choice', prompt: 'Treatment right now', options: [{ v: 'on', label: 'On treatment' }, { v: 'break', label: 'On a break' }] },
    ] },
    { key: 'mood', title: 'Mood check (PHQ-2)', blurb: 'Two standard questions, weekly.', cadence: { perWeek: 1 }, questions: [
      { id: 'phq1', short: 'Low interest', type: 'choice', prompt: 'Over the last 2 weeks, how often have you had little interest or pleasure in doing things?', options: ['Not at all', 'Several days', 'More than half the days', 'Nearly every day'].map((l, i) => ({ v: i, label: l })), alertAt: 3 },
      { id: 'phq2', short: 'Feeling down', type: 'choice', prompt: 'Over the last 2 weeks, how often have you felt down, depressed, or hopeless?', options: ['Not at all', 'Several days', 'More than half the days', 'Nearly every day'].map((l, i) => ({ v: i, label: l })), alertAt: 3 },
    ] },
    { key: 'vitals', title: 'Vitals from my watch', blurb: 'Resting heart rate and temperature, filled in from the device.', cadence: { perDay: 1 }, questions: [
      { id: 'hr', short: 'Heart rate', type: 'number', prompt: 'Resting heart rate', unit: 'bpm', min: 30, max: 220, def: 70, normal: [40, 130], source: 'device', optional: true, alertAt: 120 },
      { id: 'temp', short: 'Temperature', type: 'number', prompt: 'Temperature', unit: '°F', min: 90, max: 110, step: 0.1, def: 98.6, normal: [95, 102], source: 'device', optional: true, alertAt: 100.4 },
    ] },
  ];
  const api = { LIBRARY, faces };
  if (typeof module !== 'undefined') module.exports = api; else root.Library = api;
})(typeof window !== 'undefined' ? window : globalThis);
