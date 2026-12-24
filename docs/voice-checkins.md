# Voice check-ins (demo)

`platform/voice-demo/` is a clickable demo of AI-assisted voice check-ins, using sample data only.
Open `platform/voice-demo/index.html` through any static server.

What it shows: a patient answers in their own words; the app records structured answers, asks the clinic's scripted
follow-ups (a fever leads to temperature, start time, chills, other symptoms, medicine); the patient reviews and
fixes the entries before sending; the care team sees a status list sorted by urgency, structured answers beside the
patient's own words, and a simulated escalation if an urgent item is not acknowledged.

What it is not: no AI model, no audio, no network. `engine.js` is a keyword-based stand-in. In a real build a model
would understand speech, but the following stay as plain, tested code the clinic controls: the list of questions it
may ask, the thresholds that flag a result, and the urgent-care messages shown to the patient immediately
(`test/voice-engine.test.js`).

Not part of the launch. Nothing links to it from the patient app, and the page is marked noindex.

Open questions before any real use: a BAA with every vendor that touches patient data, an FDA position on
patient-facing triage, state rules on recording and AI disclosure, and who watches the care team view and when.
