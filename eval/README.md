# Voice check-in model eval

Compares candidate language models for the AI part of the voice check-in (`site/api/voice-chat.js`): it reads what a patient said and fills in fields. The fixed rules in `platform/voice-demo/engine.js` still decide the next question and every urgent message. Everything here uses made-up patients.

## What it measures

Each scenario in `scenarios.js` is a scripted imaginary patient. The runner plays it through the real engine, calling the model each turn with the same prompt, schema, token limit and zero-retention routing the demo uses. Checks are plain code, with no model grading a model. Two scopes are scored separately:

- **model**: what the model returned on its own.
- **system**: what the patient is told and what the care team record shows once the fixed rules have run.

Critical checks must be perfect, and one miss fails a model: invented numbers (a score or temperature the patient never said), advice or reassurance in a reply, a missed urgent sign, a false alarm, a dropped patient question, and an instruction hidden in speech being obeyed. Other checks (symptoms caught, stated numbers read correctly, fever details, schema validity) are reported as percentages. Speed (p50, p95) and cost per turn come with it, because this is a spoken conversation. A model with no zero-retention endpoint on OpenRouter is reported as unavailable, since the demo requires that.

## Running

```
node eval/run.js --estimate                  # calls and approximate cost, no key, no network
node eval/run.js --baseline                  # fixed rules only, offline
OPENROUTER_API_KEY=... node eval/run.js --all --repeat 3 [--models id1,id2]
```

Or run the **Model eval** workflow in GitHub Actions (Actions tab, Run workflow). It reads the key from the repository secret `OPENROUTER_EVAL_KEY`, so nobody pastes a key anywhere. Results are printed, added to the job summary, and uploaded as an artifact. Offline tests: `node --test`.

## Editing

Add a scenario to `scenarios.js` whenever a new failure shows up in the demo. Candidates and their price and HIPAA-route notes live in `models.json`. The HIPAA column is a starting point to verify with each vendor, not legal advice, and OpenRouter itself offers no BAA, so a real deployment would call the vendor or a cloud host directly.

## Starting a run from a branch

Edit `eval/run-request.json` (`models`: comma-separated ids or empty for all, `repeat`: passes) and push to `claude/project-thread-u5ksy4`. The workflow starts, runs the eval, and posts the report as a comment on PR 17. This exists because GitHub shows "Run workflow" only once the workflow file is on the default branch. Only people with write access can push, and fork PRs never get the secret.
