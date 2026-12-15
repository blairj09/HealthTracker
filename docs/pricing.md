# Pricing options (draft for discussion)

**Principle:** patients are never charged for the core experience. Practices pay monthly, based on *active patients*: anyone who answered at least one check-in that month. Invited-but-silent patients are free, which makes it easy for a clinic to invite everyone.

## What it costs us to run

| Stage | Monthly cost | Notes |
|---|---|---|
| Today (no real patient data) | about $25 | Supabase Pro. Fine for building and demos with synthetic data. |
| First real practice (HIPAA) | about $1,050 floor | Supabase Team ($599) + HIPAA add-on (reported to start near $350) + point-in-time recovery (~$100). The add-on price is not published and the figure comes from a third-party article quoting a Supabase maintainer from 2025, so get a quote before relying on it. A signed BAA is required before any practice sends real data. |
| Other | varies | Email/SMS provider that will sign a BAA, error tracking that never sees patient data, legal review, risk assessment. |

Market reference (vendor-published, so treat as rough): remote-monitoring software is commonly listed at about $10 to $40 per patient per month, or $100 to $500 per provider per month, and full-service programs at $40 to $80 per patient. Sources: [HealthArc pricing overview](https://www.healtharc.io/blogs/remote-patient-monitoring-pricing-structure-and-models-for-healthcare-providers/), [Supabase HIPAA cost breakdown](https://pulore.com/blog/supabase-hipaa-compliance).

## Option A: simple per-patient

- Individuals: free.
- Practices: **$12 per active patient per month**, $99 monthly minimum.
- Pro: easiest to explain, scales from the first patient. Con: bills move month to month, which makes clinics hesitate to enroll everyone. Break-even on the infrastructure floor is about 90 active patients.

## Option B: tiers by active patients (suggested)

| Plan | Price | Includes |
|---|---|---|
| Patient | Free | Unlimited check-ins, trends, visit summary |
| Starter | $149/mo, up to 25 active patients | Question builder, alert levels, patient list |
| Practice | $449/mo, up to 100 | Multiple clinicians, access logs, exports, signed BAA |
| Clinic | $1,199/mo, up to 300 | SSO, audit reports, priority support |

Beyond a tier: $4 per extra active patient. Annual prepay: two months free.
- Pro: predictable invoices, and the BAA and compliance work is priced into Practice and above. Effective price is about $4 to $6 per active patient, well under the market range, so there is room to raise it. Three Practice customers cover the infrastructure floor.
- Con: tier cliffs. Mitigated by the per-patient overage.

## Option C: per clinician plus per patient

- **$99 per clinician per month + $3 per active patient.**
- Pro: tracks the people who feel the value. Con: penalizes small teams with many clinicians and is harder to quote.

## Individuals and families

Free forever: the check-in, trends and the visit summary export are the product people recommend to each other, so paywalling them slows the whole practice funnel. A possible later add-on is **Plus at about $4/month** for encrypted cloud backup and syncing across devices. In solo mode the app is generally outside HIPAA; as soon as a clinician is connected the service handles patient data on the practice's behalf (see the plan doc).

## Health systems and pilots

A large institution (for example a cancer center pilot) will not buy from a price page. Expect: a pilot agreement, a security questionnaire, a BAA, possibly IRB or quality-improvement review, and an annual contract. Suggest a **time-boxed paid pilot** (or a discounted one in exchange for a case study) and custom pricing per enrolled patient after that. Do not enroll real patients until the compliance hardening phase is done.

## Open questions for James

1. Option B as the headline, with A or C held back for negotiations?
2. Free for individuals forever, or add Plus early to test willingness to pay?
3. Do we want a published price for health systems, or "contact us" only?
4. Whether anything here is billable by the practice (for example remote monitoring codes) depends on device and documentation rules. Not assumed in these numbers; worth checking with a billing expert before any claim to customers.
