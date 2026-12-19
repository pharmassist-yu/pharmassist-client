# SCRUM-137 — S6-11: Health profile persistence and medication list

## Traceability and implementation

SoW FR-1.3–1.9 pp.28–29, §8.8 p.45 and NFR-4.7 p.34. Depends on S6-07 and S6-10.
Implementation is based on client commit `7c5e9a3` and backend commit `fc5a60f`
(the supplied snapshots). No backend changes are included.

| Acceptance criterion | Implemented behavior |
| --- | --- |
| Saved profile reloads with correct age, sex, pregnancy and breastfeeding | Authenticated GET of profile; ISO date is converted to Turkish date without timezone conversion. Saved age is read from the backend; draft age uses existing calculation. Null sex/status remains unspecified; false remains No. |
| Add, edit and remove conditions, categorized allergies and medications (dose, unit, frequency) | Independent lists, actual catalog IDs, entry UUID and version, regular/as-needed frequency and catalog units. Medication edit changes regimen, per backend contract; product replacement is a separate add/remove. |
| Missing vs none, failed saves preserve edits and never claim success | Separate list status controls; data loading and failures are not rendered as empty profiles. Error retains draft/selection; only a validated server write response updates saved state. Explicit refresh after conflict keeps drafts. |
| Existing validation, stable identifiers, outdated requests cleared on account change | Reuses date/selection validation, adds technical dosage validation, checks session generation before dispatch and after responses, aborts on unmount, keys loader by authenticated user and session. |

Account name/email are read-only because the backend profile contract only permits birthDate, sex,
pregnant and breastfeeding. Blank birth date and unspecified status map to null, consistent with
the backend. Gender-selection behavior from SCRUM-124 is retained; selecting male explicitly clears
pregnancy/breastfeeding. The server itself does not impose a clinical dependency between these fields.
Allergy types are separate lists; changing category requires add/remove, not an atomic cross-list move.
Multiple medication entries for a single product are supported by the backend (separate regimens).
Clinical dose limits/recommendations, risk calculations and reminder scheduling are out of scope.

## Automated verification

`npm run test:health-profile` runs existing validation plus the new local HTTP contract tests.
Preparation results (Node v24.24.0):
- Health-profile suite: 23 passed (8 existing validation + 15 new contract tests).
- Regression selection: 86 passed (all runnable test files, excluding authenticationValidation.test.mjs
  because the installed dependency unicode-segmenter was unavailable in this workspace).
- Full suite cannot be declared passing until the missing dependency is installed and the complete
  authentication validation suite is rerun locally.

The HTTP server in these tests is a stub, not the real Spring Boot service or MySQL. The two-account
test changes the simulated native credential and session generation; it does not replace the
real sign-out/sign-in walkthrough.

## Real environment prerequisites

Use the current local backend with Flyway migrations applied, authentication, TCKN registration,
and the approved dataset. Configure the environment as in the backend README. In particular:

- `PHARMASSIST_PROFILE_KEK` must be configured as an independent, stable key. Do not generate a
  replacement if a profile key already exists: existing encrypted records would become unreadable.
  Never paste keys, real patient data or TCKN values into test reports.
- WHO ICD API credentials (`PHARMASSIST_ICD_CLIENT_ID` and `PHARMASSIST_ICD_CLIENT_SECRET`) are needed
  to search/select new conditions; if they are missing the UI must show the catalog outage, not
  a false empty result. An approved excipient dictionary is required for excipient selections.
- Use the established HTTPS dev proxy for web cookie authentication and the existing mobile
  session setup for iOS/Android. Use synthetic local test accounts, registered via the approved
  test registration flow, and test records only.

## Manual two-account walkthrough — 2026-12-19 (before review fixes)

Results below reflect the developer-reported local backend walkthrough on web and physical iPhone.
Partial and blocked results distinguish unexecuted scenarios from observed behavior. The review
fixes require a fresh regression run; no real patient details or identifiers are included.

| Step | Action | Expected result | Actual |
| --- | --- | --- | --- |
| 1 | Sign in as synthetic account A; open Health Profile | Loading then authoritative profile; identity and TCKN registration status shown; no raw identifier | Passed (web/iOS access) |
| 2 | Set valid birth date, female, pregnancy No, breastfeeding unspecified; save | Save confirmation only after response; age matches birth date; no ≠ unspecified | Passed |
| 3 | Add a condition through ICD search; edit using another valid result; add active and excipient allergies; edit one of each | Catalog IDs retained; duplicate conditions/allergies rejected; independent categories | Partial: both allergy categories passed; ICD-11 condition search/CRUD blocked by missing credentials |
| 4 | Add a test medicine via search; enter a positive test dose, select a catalog unit, and set regular interval/count | Saved regimen shown; no clinical recommendation or reminder schedule | Passed |
| 5 | Edit medicine dose, unit and frequency (including as-needed with empty frequency triplet); test invalid/partial inputs | Valid updates persist; invalid input does not submit | Partial: medication edits and persistence passed; specific as-needed and invalid-input cases automated, not separately confirmed manually |
| 6 | Sign out, sign in as account A | Demographics, condition, both allergy categories, medication and dose/frequency reload | Partial: demographics, allergies and medication persistence passed; condition persistence blocked |
| 7 | Sign out A, sign in as independent account B | No A values; B's own saved values/statuses only. Add different values to B and sign out | Passed |
| 8 | Sign in again as A | Original A records unchanged; B records not exposed. Repeat for B | Passed for A re-login; additional B re-login not separately recorded |
| 9 | Remove each kind of record and explicitly mark a now-empty list as none reported; clear declaration | After final deletion status is not recorded; explicit none is distinct and survives sign-in | Partial: allergy and medication CRUD and explicit none passed; conditions blocked; clearing declaration not separately recorded |
| 10 | While editing demographics or a list entry, interrupt network before save | No success message; unchanged server state in case request never arrived; draft retained; retry or refresh on reconnect. If outcome was uncertain, inspect current server values before retry | Passed for demographic offline save and retry; list-entry offline save not separately recorded |
| 11 | Change section in another valid session/device; attempt a stale edit | Backend conflict; saved state not overwritten; draft remains; explicit refresh and current record comparison | Not manually executed; conflict rejection covered by automated tests |
| 12 | Delay a profile/catalog request and switch account/sign out | Old response cannot populate new account or dispatch a stale authenticated write | Not manually executed; stale response/write and abort covered by automated tests |
| 13 | Test date picker, modal keyboard avoidance, search errors, loading and retry in web and iOS/Android | Functional responsive screens; content and save actions reachable; failed loads are not blank/missing data | Passed for tested web and physical iPhone layout, date picker and keyboard behavior; Android not executed; broader loading/retry scenarios not separately recorded |

## Local commands

```text
npx tsc --noEmit
npm run lint
npm run test:health-profile
npm run test:authentication
npm run test:medication-api
npm run test:tckn-registration
```

The development workspace used for patch preparation lacked the npm dependency cache (offline
installation could not resolve dependencies); full TypeScript, ESLint and runtime verification of the review fixes must be performed in the
developer's installed local environment.

## Local verification results (original PR, before review fixes) — 2026-12-19

### Automated tests

- TypeScript: Passed
- ESLint: Passed without warnings
- Health profile: 23/23 passed
- Authentication: 24/24 passed
- Medication API: 12/12 passed
- TCKN registration: 11/11 passed

TypeScript, ESLint and health profile tests were
rerun successfully after the final UI fixes.

### Manual integration tests

| Scenario | Result |
| --- | --- |
| Profile loading and demographic persistence | Passed |
| Active ingredient and excipient allergy management | Passed |
| Medication CRUD and dosage persistence | Passed |
| Failed save and draft preservation | Passed |
| Missing vs none-reported states | Passed for tested lists |
| Two-account data isolation | Passed |
| Web responsive layout | Passed |
| Physical iPhone integration using Expo Go | Passed |
| iOS date picker and calendar boundary cases | Passed |
| ICD-11 condition catalog and CRUD | Blocked |

### Issues resolved during manual testing

- Fixed overlapping profile cards on web.
- Fixed web date input focus.
- Corrected iOS date picker timezone-related
  day offset.
- Verified month-end, year-start and leap-day
  selections.

### Remaining verification

The previous ICD-11 testing blocker has been resolved.
WHO API credentials were configured in the local backend,
and live condition CRUD and persistence tests passed.

Stale requests and conflict handling are covered
by automated tests. Dedicated manual concurrency
scenarios and Android runtime testing remain unverified.

## Review follow-up verification (2026-12-19)

- Medication POST/PUT responses must match the submitted dose value, unit ID, current unit code,
  frequency type, count, interval value and interval unit. Newly added entries must have a new UUID;
  another matching regimen cannot validate a different new record. Invalid responses are not success.
- Profile int64 fields use exact integer tokens and lossless header arithmetic above JavaScript's
  safe integer range. The medication search API already returns decimal string IDs; those are validated
  and converted without rounding. Profile request IDs remain JSON integers, not quoted strings.
- Editing loads the current unit catalog, compares the saved code with the current ID/code, preserves
  the stored regimen for review, and requires an explicit valid selection when needed. A reused ID
  with a changed non-null code is not eligible, consistent with the backend's rejection rule.
  No automatic clinical unit conversion is performed.
- Health profile suite in the review workspace: 28/28 passed (23 existing plus five new tests covering
  mismatched response fields, duplicate-product candidate identity, stored/current unit consistency,
  exact int64 wire values, and large entry/list versions). These use a local HTTP stub, not WHO/MySQL.
- The original manual walkthrough above represents pre-review verification. Follow-up integration
  test results are documented below. The previous ICD-11 testing blocker has been resolved.
### Review retest results — 2026-12-19

WHO ICD-11 API access was configured securely in
the local backend environment, resolving the
previous integration testing blocker.

- ICD-11 condition search: Passed
- Condition creation: Passed
- Duplicate condition prevention: Passed
- Condition editing: Passed
- Condition persistence after sign-out/sign-in: Passed
- Condition removal: Passed
- Explicit none-reported state: Passed
- Medication regression testing: Passed
- Health profile automated tests: 28/28 passed

No API credentials were committed to the repository.