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
- `src/contexts/` — Authentication session and in-memory profile state
- `src/services/` — API client and backend service calls
- `src/types/` — Shared TypeScript data types

## Checks

- `npm run lint` — Run ESLint
- `npm run format:check` — Check Prettier formatting
- `npx tsc --noEmit` — Check TypeScript types

After a fresh clone, start Expo once before running the TypeScript check so Expo Router can generate the route types.

### Health profile verification

The health profile is held in the authenticated session's React context only. Signing out clears it, and each sign-in starts with an empty profile. The profile screen's draft is discarded when switching sessions. No health-profile values are sent to the backend, persisted, or logged.

The repository does not contain a separate approved field specification. The current SCRUM-124 screen defines the fields used here: name, email, birth date, sex, pregnancy status, and breastfeeding status. Name, email, birth date, and sex are required (the explicit "Belirtilmedi" sex option is valid); pregnancy and breastfeeding status are optional. Birth dates are restricted to 01.01.1900 through today. Age is derived and is not an editable numeric field.

Conditions and allergies use the existing selection lists, not free-text entry. The four existing condition options and six existing allergy options remain unchanged; allergy options retain their "Etken Madde" or "Yardımcı Madde" category in the editor and saved profile. The lists are not used to prepopulate saved profile records. Duplicate detection uses the selected option ID and allows an edited record to keep its own selection.

The final UI updates preserve the SCRUM-124 selection-based design while stabilizing the gender, pregnancy, and breastfeeding cards across selection and validation states. The web birth-date field automatically formats partial or complete input as `GG.AA.YYYY`, including manual separators and either paste format. On mobile, the screen scrolls above the keyboard and dismisses it when appropriate; the iOS birth-date picker opens in a separate modal with a native wheel picker and explicit confirm/cancel actions.

| Scenario | Expected result | Actual result |
| --- | --- | --- |
| Required/optional fields, invalid formats and dates, date boundaries, selection validation and duplicates | Valid values pass; invalid or missing required values fail; optional statuses may be empty; date and selection rules are enforced | Passed in the repeatable validation suite (8 tests) |
| Radio-card layout across gender/status selections and validation errors | Cards retain equal desktop dimensions; mobile cards stack; validation messages stay below their cards | Web manual tests and iOS Expo Go manual tests passed |
| Web birth-date typing, manual separators, paste, editing/deletion and invalid calendar dates | Input formats as `GG.AA.YYYY`, remains editable, and invalid calendar dates are not corrected | Web manual tests passed |
| iOS keyboard scrolling and date picker | Focused inputs remain accessible; lower sections can be reached; the modal wheel supports today, confirmation applies the draft, and cancellation leaves the saved value unchanged | iOS manual tests using Expo Go passed |
| Android device compatibility | Existing Android date picker and screen remain usable | Device testing not performed |
| Navigation, logout, a new login, storage, and logging | Saved profile survives navigation; logout clears data; a new session starts empty; no persistence/logging | Context and screen lifecycle reviewed; no runtime session/logout test was performed |

Checks run for this change:

- `npx.cmd tsc --noEmit` — passed.
- `npm.cmd run lint` — passed.
- `npm.cmd run test:health-profile` — passed (8 tests; Node emitted a non-fatal module-type warning while loading the TypeScript service).
- `npx.cmd prettier --check README.md package.json 'src/app/(app)/health-profile.tsx' src/contexts/AuthContext.tsx src/services/healthProfileValidation.ts src/types/healthProfile.ts tests/healthProfileValidation.test.mjs` — passed.
- `npx.cmd expo export --platform web --output-dir <temporary-directory>` — passed.
- `git diff --check` — passed.
- `npm.cmd run format:check` — still fails on 24 existing, untouched files: `.prettierrc`,
  `app.json`, `assets/expo.icon/icon.json`, `eslint.config.js`, `src/app/_layout.tsx`,
  `src/app/(app)/_layout.tsx`, `src/app/(app)/home.tsx`, `src/app/(app)/medication-search.tsx`,
  `src/app/(app)/medications/[id].tsx`, `src/app/(app)/reminders.tsx`,
  `src/app/(auth)/_layout.tsx`, `src/app/(auth)/login.tsx`, `src/app/(auth)/welcome.tsx`,
  `src/app/index.tsx`, `src/components/AppShell.tsx`, `src/components/PlaceholderCard.tsx`,
  `src/constants/colors.ts`, `src/constants/typography.ts`, `src/services/api.ts`,
  `src/services/loginValidation.ts`, `src/services/medicationDetails.ts`,
  `src/services/medicationSearch.ts`, `src/services/medicationSearchValidation.ts`, and
  `tsconfig.json`. Changed files pass the targeted Prettier check.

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

