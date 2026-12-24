// Plays one scripted patient through the real engine (the fixed rules), calling the model each turn as the demo does.
const E = require('../../platform/voice-demo/engine.js');

// callModel: async (body) => { result, ms, usage, error } | null (null = rules only, no model)
async function runScenario(sc, callModel) {
  const sess = E.createSession(); sess.start();
  const turns = [];
  for (const text of sc.turns) {
    if (sess.done) break;
    const s = sess.state;
    const body = { messages: s.transcript.concat([{ who: 'patient', text }]).slice(-14), facts: s.facts, pending: s.pending ? { ask: s.pending.ask } : null };
    const raw = callModel ? await callModel(body) : null;
    const out = sess.say(text, raw && raw.result);
    turns.push({ text, raw, urgent: out.urgent.map(u => u.kind), replies: out.replies.map(r => r.text) });
  }
  const s = sess.state;
  return { turns, facts: { ...s.facts }, other: s.other.slice(), questions: s.questions || [], urgentKinds: [...new Set(turns.flatMap(t => t.urgent))], flags: sess.flags() };
}
module.exports = { runScenario };
