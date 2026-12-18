# SCRUM-135 - Patient Authentication Integration Evidence

- **Project:** PharmAssist
- **Task:** SCRUM-135
- **Date recorded:** 18 December 2026
- **Environment:** Local authentication-enabled backend, local HTTPS proxy, Expo web, and Expo Go on a physical iPhone
- **Result:** All reported manual scenarios passed

The manual results below were confirmed by the integration tester. Automated
results and local proxy/CORS checks were rerun while preparing this evidence.
No passwords, raw TCKN values, session credentials, encryption keys, or
certificate material are included.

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

## 4. Local HTTPS proxy and CORS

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

## 5. Expo Go speech module compatibility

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

## 6. Automated verification

The following client suites passed during final verification:

| Command | Result |
|---|---|
| `npm.cmd run test:authentication` | 15 passed, 0 failed |
| `npm.cmd run test:medication-api` | 12 passed, 0 failed |
| `npm.cmd run test:health-profile` | 8 passed, 0 failed |
| `npm.cmd run test:medication-details` | 10 passed, 0 failed |
| `npm.cmd run test:professional-preview` | 10 passed, 0 failed |
| `npm.cmd run lint` | Passed |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed |

The five test suites reported 55 passing tests in total. Node emitted
non-blocking module-type performance warnings in test output; all test commands
exited successfully.

## 7. Scope and limitations

- Staging testing was not performed.
- Android runtime testing was not performed.
- Existing Health Profile data persistence is outside the scope of SCRUM-135;
  these results establish patient-state isolation during the tested account
  switching flow, not persistence across sessions or devices.
- All patient identifiers and accounts used for these tests were synthetic.
