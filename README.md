# PharmAssist – Client

React Native + Expo client (web, Android, iOS) for the PharmAssist application.

PharmAssist: AI-supported personalized medication information system. Checks drug interactions, contraindications and equivalent medication candidates based on a user's health profile. YU Senior Project 2026-2027.

## Environment

- **Expo SDK:** 58 (`~58.0.26`)
- **React Native:** `0.88.1`
- **React:** `19.3.0`
- **TypeScript:** `~6.0.3`
- **Node.js:** 24 LTS, version 24.3.0 or newer within the 24.x release line
- **npm:** Use the version bundled with Node.js.
- **Expo Go:** Install the version that supports Expo SDK 58 on your Android device or iPhone.

## Local setup

Clone the repository and install the locked dependencies:

```bash
git clone https://github.com/pharmassist-yu/pharmassist-client.git
cd pharmassist-client
npm ci
```

Start the backend following the [backend setup guide](https://github.com/pharmassist-yu/pharmassist-backend#local-setup), then copy the API configuration template:

```bash
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

- **Web on the same computer:** Keep `EXPO_PUBLIC_API_URL=http://localhost:8080`.
- **Android or iPhone on the same Wi-Fi:** Replace `localhost` with the backend computer's local IP address. For example, use `EXPO_PUBLIC_API_URL=http://192.168.1.42:8080` if that is its address.

Use the base URL without an `/api` suffix. Restart Expo after changing `.env`. Keep secrets out of `EXPO_PUBLIC_*` variables because Expo includes their values in the client bundle. Authentication is available only when the configured backend implements the SCRUM-132 contract.
For local web authentication testing with the required HTTPS same-origin setup, follow
[the temporary local authentication proxy guide](./docs/local-auth-proxy.md).
For the Vercel staging web deployment configuration and local fallback workflow, see
[the staging web deployment guide](./docs/staging-web-deployment.md).

## Run the client

### Web

Run `npm run web` and open the local address printed by Expo in your browser.

### Android and iPhone

1. Connect your computer and phone to the same Wi-Fi and run `npm start -- --go`.
2. On Android, open Expo Go and scan the terminal QR code. On iPhone, scan it with the Camera app and tap the prompt to open Expo Go.
3. If iOS asks whether Expo Go can access the local network, allow it for this test. Keep the Expo server running.

If your phone and computer are on different networks, stop Expo with `Ctrl+C` and use `npm start -- --go --tunnel`. If Expo asks you to sign in, run `npx expo login` and use the same Expo account on your phone. Scan the new QR code. The Expo tunnel serves the client only. To test the backend connection, the phone also needs a route to the backend URL.

### OCR Proof of Concept (Development Build)

The standard application can still be run using Expo Go.
A native development build is required only for testing
the OCR proof of concept.

Build and install the development application:

- iOS: `npx expo run:ios --device`
- Android: `npx expo run:android --device` (not yet verified)

For subsequent sessions, start Metro using:

    npx expo start --dev-client

Add `--tunnel` if required for connectivity.

Sign in, navigate to the medication search screen,
and select **OCR Test**.

The OCR test screen is accessible only in supported
mobile development builds with the native OCR module
available. It is disabled in Expo Go, web, and
production builds.

For detailed setup instructions, test results, and
limitations, see the [OCR feasibility report](docs/SCRUM-120-ocr-feasibility.md).

### Verify the backend connection

Open Home (**Ana Sayfa**) and check the **Sunucu Bağlantısı** card. A successful connection shows HTTP 200 and `ok`. If the card shows an error, open `/api/ping` at the configured backend URL in the browser on the same device. Once the endpoint responds, tap **Tekrar Dene** in the app.

## Project Structure

- `src/app/` — Expo Router screens and layouts
- `src/components/` — Reusable UI components
- `src/constants/` — Design tokens (colors, typography)
- `src/contexts/` — Authentication session and account lifecycle
- `src/services/` — API client and backend service calls
- `src/types/` — Shared TypeScript data types

## Checks

- `npm run lint` — Run ESLint
- `npm run format:check` — Check Prettier formatting
- `npx tsc --noEmit` — Check TypeScript types

After a fresh clone, start Expo once before running the TypeScript check so Expo Router can generate the route types.

### Health profile and medication list (SCRUM-137)

The patient profile loads from authenticated `GET /api/v1/profile` after TCKN registration.
The backend remains the authoritative source; no profile data is placed in client persistent storage.
Uncommitted form edits are kept in component memory and are discarded when leaving the authenticated
session. Successful writes reload on subsequent sign-in. Account identity (name and email) is displayed
from authentication and is read-only because the demographics API has no identity update operation.

The demographics form reuses existing Turkish input/date validation and native date pickers. It supports
missing demographics as null and retains the existing male-selection behavior (pregnancy/breastfeeding
are cleared when male is explicitly selected). Age is displayed from the backend for the saved date and
calculated for a changed draft date. Conditions and both allergy categories use backend catalog IDs.
Medication search reuses the medication API; dose units come from the profile catalog. Medication edits
change the recorded dose, unit and frequency, not the product identity. A different product requires
adding it and removing the previous entry. No risk calculation or reminder schedule is performed.

The lists distinguish `NOT_RECORDED`, `NONE_REPORTED` and `PRESENT`. Every mutation uses the current
section version in `If-Match`; edits/deletes also send `X-Entry-Version` and the entry UUID. Server errors
and version conflicts preserve unsaved changes and provide retry/reload options without optimistic success.
Catalog availability errors are shown instead of fictitious results. Profile requests use existing native
token or web CSRF handling, session generation checks, and abort signals.

Run:

- `npm run test:health-profile` — validation and local HTTP contract tests, including simulated account switching.
- `npx tsc --noEmit` and `npm run lint` — run with installed project dependencies.
- See [SCRUM-137 verification and two-account walkthrough](docs/SCRUM-137-integration-evidence.md) for backend
  prerequisites and manual web/mobile checks.

## Authentication

The client uses the backend `/api/v1/auth` contract. Native Android and iOS sessions use Expo
SecureStore and `X-Auth-Token`. Web sessions use the backend HttpOnly session cookie and require
same-origin HTTPS or same-site subdomains, credentialed requests, and the `X-CSRF-TOKEN` header.
No authentication credential is stored in localStorage or sessionStorage.

Patients whose server-provided `tcknRegistered` status is false are routed to TCKN registration
before opening Health Profile. The client submits the identifier to `PUT /api/v1/profile/tckn`
using the authenticated session and the existing CSRF protection for web. The raw value is kept
only in the registration form and request; the backend returns registration status, not the
identifier. Run `npm run test:tckn-registration` for the focused validation, route, privacy, and API
contract tests.

