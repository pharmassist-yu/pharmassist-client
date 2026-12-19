# SCRUM-136 TCKN Registration Integration Evidence

- **Project:** PharmAssist
- **Task:** SCRUM-136
- **Date recorded:** 18 December 2026
- **Result:** Manual integration scenarios reported passed; automated checks are recorded below.

This evidence distinguishes user-reported manual testing from automated checks
run during final pre-PR verification. No raw TCKN values, credentials, account
details, or secrets are recorded.

## 1. Manual integration results

The integration tester reported testing against the real local backend on Web
and a physical iPhone using Expo Go. All scenarios below were reported as
passed; the platform is called out where the report was platform-specific.

| Scenario | Platform | Result |
|---|---|---|
| Profile navigation for patients without a registered TCKN | Web and iOS | Passed |
| Direct Health Profile URL redirects before access | Web | Passed |
| TCKN input validation | Web and iOS | Passed |
| Successful registration navigates to Health Profile | Web and iOS | Passed |
| Duplicate TCKN is rejected without disclosing account information | Web and iOS | Passed |
| Registration status remains complete after logout and subsequent login | Web and iOS | Passed |
| Network failure shows retry feedback; registration succeeds after retry | Web and iOS | Passed |
| Numeric keyboard and automatic keyboard avoidance keep the form usable | Physical iPhone, Expo Go | Passed |

These are user-reported results, not tests independently executed by the
assistant during this pre-PR verification.

## 2. Automated test suites

All six existing project test scripts were run:

| Command | Result |
|---|---|
| `npm.cmd run test:medication-details` | 10 passed, 0 failed |
| `npm.cmd run test:health-profile` | 8 passed, 0 failed |
| `npm.cmd run test:medication-api` | 12 passed, 0 failed |
| `npm.cmd run test:authentication` | 24 passed, 0 failed |
| `npm.cmd run test:tckn-registration` | 11 passed, 0 failed |
| `npm.cmd run test:professional-preview` | 10 passed, 0 failed |

**Total: 75 tests passed, 0 failed.**

## 3. Final pre-PR checks

| Command | Result |
|---|---|
| `npx.cmd tsc --noEmit` | Passed |
| `npm.cmd run lint` | Passed |
| `npm.cmd run format:check` | Failed: Prettier reports 60 files across the repository. The changed-file check reports only `src/services/api.ts`; the committed `HEAD` version of that file also fails Prettier. Other changed files, including this document, pass targeted Prettier checks. |
| `git diff --check` | Passed for tracked changes |
| `npx.cmd expo export --platform web` | Export completed successfully; process exited with code 0 after an Expo force-exit notice |

## 4. Review and privacy notes

- Route protection continues to rely on authenticated session state and the
  server-provided `tcknRegistered` flag.
- The raw identifier is transient to the registration input and required API
  request. It is not persisted, put in navigation parameters or URLs, or
  written to client logs. Registration responses expose status, not the
  identifier.
- Duplicate responses provide generic feedback and do not disclose another
  patient's identity or account details.
- The navigation, route-guard, API, form, tests, and README changes were reviewed
  together. No unrelated implementation changes or sensitive values were
  identified.

## 5. Tests not performed independently

- The assistant did not rerun the real-backend Web or physical-iPhone manual
  scenarios; those results are reported by the integration tester above.
- Android device/runtime integration testing was not performed.
- Staging or production integration testing was not performed.
## PR #23 Review Follow-up — 2026-12-19

The Health Profile now displays the TCKN registration status using the backend-provided `tcknRegistered` flag. Only the registration status is displayed; no raw identifier is retrieved, displayed, or persisted.

### Manual integration testing

Tests were performed against the local backend using synthetic patient accounts on Web and a physical iPhone using Expo Go.

| Scenario | Web | iOS |
|---|---|---|
| Successful registration opens Health Profile | PASS | PASS |
| Registered status is displayed | PASS | PASS |
| No raw identifier is displayed | PASS | PASS |
| Registration form is skipped after logout and subsequent login | PASS | PASS |
| Registration status remains visible after subsequent login | PASS | PASS |
| Screen layout and alignment | PASS | PASS |

Android runtime and staging tests were not performed.