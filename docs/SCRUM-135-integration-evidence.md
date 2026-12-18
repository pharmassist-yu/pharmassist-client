# SCRUM-135 - Patient Authentication Integration Evidence

- **Project:** PharmAssist
- **Task:** SCRUM-135
- **Date recorded:** 18 December 2026
- **Environment:** Local authentication-enabled backend, local HTTPS proxy, Expo web, and Expo Go on a physical iPhone
- **Result:** The original manual scenarios, both physical-iPhone logout retests, and the browser-automated web offline-logout retest passed. The initially observed web failure and its client fix are documented below.

The original manual results below were confirmed by the integration tester.
The additional failure and its successful manual retests are recorded in section 3.
Automated results and local proxy/CORS checks were rerun while preparing this
evidence. No passwords, raw TCKN values, session credentials, encryption keys,
or certificate material are included.

## 1. Web integration scenarios

All 13 scenarios were manually executed against the local backend through the
HTTPS proxy and passed.

| ID | Scenario | Result |
|---|---|---|
| W01 | Successful patient registration | Passed |
| W02 | Duplicate email registration is rejected | Passed |
| W03 | Successful patient login | Passed |
| W04 | Session restoration after browser refresh | Passed |
| W05 | Health Profile access is restricted until TCKN registration is complete | Passed |
| W06 | Logout prevents protected-route access and clears the server session, verified after refresh | Passed |
| W07 | Invalid credentials produce appropriate Turkish feedback | Passed |
| W08 | Simulated network failure produces feedback distinct from invalid credentials | Passed |
| W09 | Account switching and patient identity verification through `/api/v1/auth/me` | Passed |
| W10 | Session cookie flags verified: HttpOnly, Secure, SameSite=Strict, Path=/ | Passed |
| W11 | Genuine user activity reports successfully with the required CSRF header | Passed |
| W12 | After 31 minutes of inactivity, the session expires, authentication is required again, and `/api/v1/auth/me` is unauthenticated | Passed |
| W13 | Health Profile data is isolated between two TCKN-registered synthetic patients; allergies and medical conditions entered for Patient A are absent for Patient B | Passed |

The web session cookie was verified as `__Host-pharmassist_session`. The CSRF
token was acquired/refreshed through the backend contract and sent in
`X-CSRF-TOKEN` for state-changing requests.

## 2. iOS integration scenarios

All five scenarios were manually executed in Expo Go on a physical iPhone
connected to the local backend and passed.

| ID | Scenario | Result |
|---|---|---|
| I01 | Successful native patient login | Passed |
| I02 | Session restoration after fully closing and reopening Expo Go | Passed |
| I03 | Health Profile access is restricted until TCKN registration is complete | Passed |
| I04 | Successful logout and session cleanup verified after reopening Expo Go, following the native logout fix | Passed |
| I05 | Successful native patient registration followed by login | Passed |

## 3. Native logout fix and retest

The client previously deleted the native SecureStore credential before making
the logout request. That left the request without the required
`X-Auth-Token`; the backend rejected it and retained the session.

The client now clears protected UI immediately but retains the credential until
the logout response. A successful response clears the credential; a failed
request remains reportable and retryable. The retest succeeded: logout returned
`204`, and a subsequent `/api/v1/auth/me` request returned
`401 UNAUTHENTICATED`. The iOS logout scenario passed after this correction.

### Offline logout across application restart

An additional physical-iPhone integration test requested during PR #22 review
failed before the pending-logout change:

1. Login succeeded.
2. Network connectivity was removed.
3. Logout cleared protected screens but the server request failed.
4. Expo Go was closed before retrying logout.
5. Connectivity was restored and Expo Go was reopened.
6. The prior patient session was automatically restored.

The cause was that the failed logout left the SecureStore credential in place,
while logout intent existed only in memory. Application restart therefore
treated the credential as eligible for ordinary session restoration.

The client now persists the pending-logout marker atomically with the native
credential before sending the server logout request. Restoration checks this
state before `/api/v1/auth/me`; when logout is pending, it clears protected
in-memory state and remains unauthenticated, while retaining the credential
only for an explicit logout retry. A successful logout or confirmed
`UNAUTHENTICATED` response clears the credential and marker. An explicit
successful login replaces the old credential and clears the pending marker.
SecureStore intent-write failures are surfaced and the client attempts to
remove the local credential before allowing a future restoration.

Automated coverage simulates an offline logout, resets in-memory state while
preserving the SecureStore test data, verifies restoration does not request
`/api/v1/auth/me`, and retries logout successfully. Additional cases cover
normal native restoration, explicit sign-in replacing a pending credential,
confirmed `UNAUTHENTICATED` cleanup, and SecureStore read/write failures.

**Manual iPhone retests: PASSED.**

- After offline logout failed, closing and reopening Expo Go with connectivity
  restored kept the patient on Welcome with the pending-logout warning.
  Retrying logout succeeded and cleared the warning.
- Normal online logout succeeded; after closing and reopening Expo Go, the
  previous session was not automatically restored.

## 4. Web offline logout across browser refresh

The reviewer-requested scenario was reproduced and retested using browser
automation against the local authentication backend through
`https://localhost:8443`, with a synthetic web account:

1. Before the fix, the browser was taken offline and logout failed with
   `net::ERR_INTERNET_DISCONNECTED`.
2. After connectivity was restored and the page refreshed, the client called
   `/api/v1/auth/me`, received `200`, and restored the patient at `/home`.
3. After the fix, repeating the offline logout and refreshing online kept the
   browser at `/welcome` with the pending-logout warning. No `/api/v1/auth/me`
   request was made, so the existing HttpOnly cookie could not restore
   protected UI.
4. Retrying logout from the warning acquired fresh CSRF information, retried
   the rejected CSRF request, and received `204` from logout. A subsequent
   `/api/v1/auth/me` returned `401`, confirming the server session was revoked.

The web client now persists only a fixed non-sensitive logout marker in
same-origin browser storage before requesting logout. It stores no session
cookie, CSRF token, or patient identifier. Restoration checks the marker before
calling `/api/v1/auth/me`; the marker is cleared after successful logout,
confirmed unauthenticated logout, or a successful explicit login. Existing
HttpOnly cookie and CSRF controls were not changed. Browser-storage access
failures are reported and block session restoration or sending a logout request
without a persisted intent.

## 5. Local HTTPS proxy and CORS

Web testing used the local HTTPS origin `https://localhost:8443`. The
development reverse proxy forwarded `/api/*` and `/actuator/*` to Spring Boot
at `http://localhost:8080`, and forwarded application routes and Expo HMR to
`http://localhost:8081`. Expo was configured with
`EXPO_PUBLIC_API_URL=https://localhost:8443`.

The local backend runtime CORS allowlist must include these exact origins; the
running backend returned the matching `Access-Control-Allow-Origin` value for
both:

```text
PHARMASSIST_CORS_ALLOWED_ORIGINS=https://localhost:8443,http://localhost:8081
```

The proxy origin and Expo development origin both returned their matching
`Access-Control-Allow-Origin` value. The browser used the proxy origin so
authentication requests shared one HTTPS origin. Cookie and CSRF protections
remained enabled; no wildcard origin, CORS disablement, or CSRF bypass was
used. The local certificate was trusted for development and is not included
in this repository.

Proxy setup and cleanup instructions are in
[local-auth-proxy.md](./local-auth-proxy.md).

## 6. Expo Go speech module compatibility

The speech experiment routes imported `ExpoSpeechRecognition` during module
initialization, which caused an uncaught native-module error in Expo Go and
prevented iOS authentication testing. The routes now check native module
availability and load the speech package only when supported. Expo Go displays
an unavailable-state message; speech recognition remains available in
supported development builds. The screens and dependencies were not removed
or upgraded.

Related implementation:

- [speech-batch.tsx](<../src/app/(app)/speech-batch.tsx>)
- [speech-poc.tsx](<../src/app/(app)/speech-poc.tsx>)
- [SpeechRecognitionUnavailable.tsx](../src/components/SpeechRecognitionUnavailable.tsx)

## 7. Automated verification

The following client suites passed during final verification:

| Command | Result |
|---|---|
| `npm.cmd run test:authentication` | 24 passed, 0 failed |
| `npm.cmd run test:medication-api` | 12 passed, 0 failed |
| `npm.cmd run test:health-profile` | 8 passed, 0 failed |
| `npm.cmd run test:medication-details` | 10 passed, 0 failed |
| `npm.cmd run test:professional-preview` | 10 passed, 0 failed |
| `npm.cmd run lint` | Passed |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed |

The five test suites reported 64 passing tests in total. Node emitted
non-blocking module-type performance warnings in test output; all test commands
exited successfully.

## 8. Scope and limitations

- Staging testing was not performed.
- Android runtime testing was not performed.
- Existing Health Profile data persistence is outside the scope of SCRUM-135;
  these results establish patient-state isolation during the tested account
  switching flow, not persistence across sessions or devices.
- All patient identifiers and accounts used for these tests were synthetic.
