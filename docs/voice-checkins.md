# Voice check-ins (demo)

`platform/voice-demo/` is a clickable demo of AI-assisted voice check-ins, using sample data only.
Open `platform/voice-demo/index.html` through any static server. On hownow-care previews it is at `/app/voice-demo/`; the production build removes it.

What it shows: a patient answers in their own words; the app records structured answers, asks the clinic's scripted
follow-ups (a fever leads to temperature, start time, chills, other symptoms, medicine); the patient reviews and
fixes the entries before sending; the care team sees a status list sorted by urgency, structured answers beside the
patient's own words, and a simulated escalation if an urgent item is not acknowledged.

What it is, by default: no AI model, no audio, no network. `engine.js` is a keyword-based stand-in. In a real build a model
would understand speech, but the following stay as plain, tested code the clinic controls: the list of questions it
may ask, the thresholds that flag a result, and the urgent-care messages shown to the patient immediately
(`test/voice-engine.test.js`).

Not part of the launch. Nothing links to it from the patient app, and the page is marked noindex.

Open questions before any real use: a BAA with every vendor that touches patient data, an FDA position on
patient-facing triage, state rules on recording and AI disclosure, and who watches the care team view and when.

## AI mode (OpenRouter, preview only)

`site/api/voice-chat.js` is a Vercel function (project `hownow-care`, root directory `site`) that lets the demo understand free speech through OpenRouter. It only runs on
non-production deployments with `OPENROUTER_API_KEY` set; on production it returns 404, so the daily-use app is unaffected.
If it is missing, slow, rate limited or wrong, the page falls back to the scripted engine.

What the model does: reads what the patient said and fills in fields (symptoms, numbers, a question for the care team,
one empathetic sentence). What stays in code: which question comes next, the thresholds that flag a result, the urgent-care
and 911 messages, and the refusal to give advice. The model's output is validated (known fields, 0 to 10 ranges, short
strings) and its sentence is dropped if it contains numbers or advice words. Emergency terms from the model can only add to
the code's own list.

Setup (Vercel project `hownow-care`, Preview environment only): add `OPENROUTER_API_KEY` and `DEMO_ACCESS_CODE`
(both required, visitors must type the code; the function stays off without it because this project's previews are public) and optionally `OPENROUTER_MODEL` (default `anthropic/claude-sonnet-5.6`). Create the key with a small credit limit.

Limits in the function: 600 characters per message, 14 messages of context, 400 output tokens, 30 requests per IP per 10
minutes (wrong access codes count) and 400 per day per server instance (best effort, memory only), 15 second timeout.

Real patients: not with this setup. OpenRouter's current data processing agreement treats protected health information as
prohibited unless a business associate agreement is in effect, and I found no BAA offered on OpenRouter's public pages.
Made-up data only. A real build would call a vendor that signs a BAA directly.
