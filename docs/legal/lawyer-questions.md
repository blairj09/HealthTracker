# Questions for a lawyer before launch

Drafts are in `site/privacy.html`, `site/health-data.html`, `site/terms.html`. Placeholders: `[OPERATOR NAME]`, `[SUPPORT EMAIL]`, `[EFFECTIVE DATE]`, `[MAILING ADDRESS]`, governing law, liability cap. Not legal advice; written by an AI assistant from public sources.

## What the app really does (checked in code, PR 10/11)
- No network calls from `platform/` apart from the service worker re-fetching its own files. No analytics, no third-party scripts or fonts, no accounts.
- Data lives in browser `localStorage` (key `ht-platform-v1`). "Delete all my data" in Settings wipes it.
- Reminders are local timers plus the browser Notification API, no push server.
- Sharing is user-initiated: print, Web Share, clipboard, CSV download.
- Doctor side is a local demo with synthetic sample patients.
- Hosting provider (Vercel) sees normal request logs (IP, user agent).
If any of this changes (analytics, email provider, Supabase, push, Sheets sync, Android app), the policy must change first.

## Rules to confirm
1. **FTC Health Breach Notification Rule (16 CFR Part 318, amended 2024).** Covers non-HIPAA health apps; "breach" includes unauthorized disclosure, not just hacks. Notice to users and the FTC within 60 days. Key question: if we never hold data, are we a "vendor of personal health records" at all? Likely little exposure today, but it applies the day any data (or analytics event) reaches a server. [FTC guidance](https://www.ftc.gov/business-guidance/blog/2024/04/updated-ftc-health-breach-notification-rule-puts-new-provisions-place-protect-users-health-apps)
2. **FTC Act section 5.** Every privacy and safety claim on the site must be literally true. "Stays on your device" is true only while nothing is sent.
3. **State consumer health data laws.** Washington My Health My Data Act (separate health-data privacy policy link on the homepage, opt-in consent, deletion, private right of action, no small-business exemption); Nevada SB 370 (similar, AG-enforced); Connecticut (health data is sensitive data). Also Maryland, Texas, California thresholds. We built `health-data.html` as the separate notice; confirm whether it is needed and whether it should be linked from the homepage footer exactly that way. [WA AG](https://atg.wa.gov/protecting-washingtonians-personal-health-data-and-privacy). New York's health privacy act status should be re-checked.
4. **Is the app a medical device?** It records and charts patient-entered symptoms and makes no diagnosis, which usually falls outside FDA device rules, but the doctor-side "flags" and alert levels deserve review before real clinical use.
5. **Terms:** liability limit, governing law, venue, disclaimers for a vulnerable user group, reminders-may-fail wording, age 18+ language.
6. **Operator:** which legal entity operates it; trademark status of HowNow Care (James is registering hownow.care).
7. **Email list:** CAN-SPAM; provider choice.
8. **HIPAA:** nothing here claims compliance. A BAA and a different policy will be needed before any clinic shares real patient data.
