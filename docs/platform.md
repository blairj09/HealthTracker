# Doctor-patient platform: what is built and what is next

Lives in `platform/` (app) and `supabase/` (database). Dad's original app at the repo root is untouched.

## The pitch, in order
1. **Patient-only first.** A guided check-in that takes seconds, trends, and a one-page **visit summary** (print/PDF, share sheet, copy text, CSV). Works with no account and no doctor. Data stays on the phone.
2. **Doctors as the upgrade.** A doctor sets the questions, the patient opts in with a code and sees exactly what will be shared, and the doctor sees a patient list with alert flags and per-patient trends.

## What works today (all on-device, no server)
- Patient app: first-run, one-question-at-a-time check-in with auto-advance and review, Today / Trends / History / Doctor tabs, reminders, visit summary export, connect-with-code flow with granular sharing, pause/stop sharing, access log.
- Doctor preview (`#/pro`): sample patients, flags from clinician-set thresholds, question-set builder with versioning and a template library, invite codes, pricing page. Entering an invite code in the patient app really connects the two views, because the local store plays the server.
- Sharing rules are pure functions (`core/policy.js`) with unit tests.

## Database (Supabase / Postgres), tested
`supabase/migrations/20261215000000_platform_init.sql` defines tables, row-level security and six `security definer` functions. `supabase/tests/rls_test.sql` checks, on a scratch Postgres: clinicians cannot read `responses` directly; they read through `clinician_patient_data()`, which honors the patient's note/device/private choices, refuses paused or unrelated links and writes the access log; a patient cannot be re-linked with a used code; clinicians cannot change a patient's sharing. Runs in CI.

## Branding
HowNow Care identity (logo E1, pine house with a check) and design system from the branding thread are applied: Atkinson Hyperlegible Next (bundled, OFL), 20px body, nothing under 18px, 56px+ targets, 64px primary buttons, select-then-Next questions with a Skip on every one, forgiving number entry ("986" becomes 98.6, "is that right?" instead of blocking), undo instead of confirm dialogs, and an in-app text size setting. Dark mode was removed because the design system defines only the light palette.

## Not built yet
- **The app does not talk to Supabase yet.** The next PR adds a Supabase store with the same interface as `core/store.js` (sign-in by email link, offline queue, sync), then deploys the schema to a project.
- Clinician sign-in with MFA, email/QR invites, real watch/Health Connect values (needs the native Android shell), push reminders.
- Compliance for any real clinic: BAA with Supabase on the HIPAA tier, risk assessment, policies, legal review. **No real patient data should touch this until then.**

## Going live checklist
1. Create a Supabase project (free tier for synthetic data), apply the migration.
2. Build the Supabase store, point the app at it, keep the local store as the offline cache.
3. For a pilot: upgrade to Team plus the HIPAA add-on, sign the BAA, enable MFA for clinicians, confirm every vendor that can see patient data is covered, get legal review.

## Safety and scope notes
- Alerts are thresholds the clinician sets, shown in a list. The app does not diagnose or advise treatment. Keep it that way to stay clear of medical-device rules.
- The built-in question templates use plain wording. PHQ-2 is free to use; ESAS and PRO-CTCAE have their own terms, so the "ESAS-style" template is labeled as such and a clinician should confirm what they adopt.
- The product name is **HowNow Care** (domain: hownow.care, to be registered by James). The name has not been checked for trademark conflicts.
