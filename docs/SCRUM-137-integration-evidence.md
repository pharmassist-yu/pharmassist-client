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

## Manual two-account walkthrough — pending

Record actual results only after running against the local backend. Do not use real patient
details or identifiers in screenshots. Repeat core steps in web and available mobile builds.

| Step | Action | Expected result | Actual |
| --- | --- | --- | --- |
| 1 | Sign in as synthetic account A; open Health Profile | Loading then authoritative profile; identity and TCKN registration status shown; no raw identifier | Pending |
| 2 | Set valid birth date, female, pregnancy No, breastfeeding unspecified; save | Save confirmation only after response; age matches birth date; no ≠ unspecified | Pending |
| 3 | Add a condition through ICD search; edit using another valid result; add active and excipient allergies; edit one of each | Catalog IDs retained; duplicate conditions/allergies rejected; independent categories | Pending |
| 4 | Add a test medicine via search; enter a positive test dose, select a catalog unit, and set regular interval/count | Saved regimen shown; no clinical recommendation or reminder schedule | Pending |
| 5 | Edit medicine dose, unit and frequency (including as-needed with empty frequency triplet); test invalid/partial inputs | Valid updates persist; invalid input does not submit | Pending |
| 6 | Sign out, sign in as account A | Demographics, condition, both allergy categories, medication and dose/frequency reload | Pending |
| 7 | Sign out A, sign in as independent account B | No A values; B's own saved values/statuses only. Add different values to B and sign out | Pending |
| 8 | Sign in again as A | Original A records unchanged; B records not exposed. Repeat for B | Pending |
| 9 | Remove each kind of record and explicitly mark a now-empty list as none reported; clear declaration | After final deletion status is not recorded; explicit none is distinct and survives sign-in | Pending |
| 10 | While editing demographics or a list entry, interrupt network before save | No success message; unchanged server state in case request never arrived; draft retained; retry or refresh on reconnect. If outcome was uncertain, inspect current server values before retry | Pending |
| 11 | Change section in another valid session/device; attempt a stale edit | Backend conflict; saved state not overwritten; draft remains; explicit refresh and current record comparison | Pending |
| 12 | Delay a profile/catalog request and switch account/sign out | Old response cannot populate new account or dispatch a stale authenticated write | Pending |
| 13 | Test date picker, modal keyboard avoidance, search errors, loading and retry in web and iOS/Android | Functional responsive screens; content and save actions reachable; failed loads are not blank/missing data | Pending |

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
installation could not resolve dependencies); full TypeScript, ESLint, Expo runtime and real
two-account verification must be performed in the developer's installed local environment.
## Local verification results — 2026-12-19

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

Live condition CRUD testing is blocked by missing
WHO ICD-11 API credentials in the local backend.
The client correctly displays a service error.

Stale requests and conflict handling are covered
by automated tests. Dedicated manual concurrency
scenarios and Android runtime testing remain unverified.
