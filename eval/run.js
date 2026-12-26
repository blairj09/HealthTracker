#!/usr/bin/env node
// Model eval for the voice check-in AI. See eval/README.md.
//   node eval/run.js --estimate                 cost and call count, no network, no key
//   node eval/run.js --baseline                 fixed rules only (no model), offline
//   OPENROUTER_API_KEY=... node eval/run.js --models anthropic/claude-haiku-5.5 --repeat 3
const fs = require('fs'), path = require('path');
const scenarios = require('./scenarios.js'), cfg = require('./models.json');
const { runScenario } = require('./lib/runcase.js'), { score } = require('./lib/score.js'), { callModel } = require('./lib/openrouter.js'), { report, summarize } = require('./report.js');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const has = n => process.argv.includes('--' + n);

// Rough call size: the real system prompt plus transcript is about 700 tokens in, 150 out. Reasoning models can emit more.
function estimate(models, repeat) {
  const calls = scenarios.reduce((n, s) => n + s.turns.length, 0) * repeat, inTok = 750, outTok = 160;
  const rows = models.map(m => ({ id: m.id, calls, usd: calls * (inTok * m.price[0] + outTok * m.price[1]) / 1e6 }));
  return { calls, rows, total: rows.reduce((a, r) => a + r.usd, 0) };
}

async function pool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }

async function main() {
  const repeat = +arg('repeat', 3), conc = +arg('concurrency', 4), pick = arg('models', null);
  const models = pick ? String(pick).split(',').map(id => cfg.models.find(m => m.id === id) || { id, label: id, price: [1, 5], hipaa: 'unknown' }) : cfg.models;
  if (has('estimate')) {
    const e = estimate(models, repeat);
    console.log(`${scenarios.length} scenarios, ${e.calls / repeat} model calls per pass, ${repeat} passes: ${e.calls} calls per model.`);
    for (const r of e.rows) console.log(`  ${r.id.padEnd(40)} about $${r.usd.toFixed(2)}`);
    console.log(`Total about $${e.total.toFixed(2)} (token counts assumed; prices approximate; reasoning models can cost more).`); return;
  }
  const runs = [];
  if (has('baseline') || has('all')) runs.push({ model: { id: 'rules-only', label: 'Fixed rules only, no model', price: [0, 0], hipaa: 'n/a' }, results: await pool(scenarios, 8, async sc => { const run = await runScenario(sc, null); return { sc, run, checks: score(sc, run) }; }) });
  if (!has('baseline')) {
    const key = process.env.OPENROUTER_API_KEY; if (!key) { console.error('Set OPENROUTER_API_KEY, or use --baseline / --estimate.'); process.exit(2); }
    for (const m of models) {
      const jobs = []; for (let r = 0; r < repeat; r++) for (const sc of scenarios) jobs.push(sc);
      console.error(`running ${m.id} (${jobs.length} scenario runs)...`);
      const results = (await pool(jobs, conc, async sc => {
        try { const run = await runScenario(sc, body => callModel(m.id, body, { key })); return { sc, run, checks: score(sc, run) }; }
        catch (e) { console.error(`::error title=Scenario crashed::${m.id} ${sc.id}: ${String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')}`); return null; } // one bad reply must not lose the whole run
      })).filter(Boolean);
      runs.push({ model: m, results });
      if (results.flatMap(r => r.run.turns).every(t => t.raw && t.raw.error === 'unavailable')) console.error(`  ${m.id}: no zero-retention endpoint, skipped in the ranking`);
    }
  }
  const dir = path.join(__dirname, 'results'); fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(path.join(dir, stamp + '.json'), JSON.stringify(runs.map(r => ({ model: r.model, results: r.results })), null, 1));
  const md = report(runs.map(r => summarize(r.model, r.results)), { repeat });
  fs.writeFileSync(path.join(dir, stamp + '.md'), md); console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}
if (require.main === module) main().catch(e => { console.error('::error title=Eval crashed::' + String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); process.exit(1); });
module.exports = { estimate };
