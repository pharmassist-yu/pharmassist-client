# Staging Web Deployment Guide (SCRUM-140 / S6-14)

This guide documents the Vercel staging deployment configuration for the PharmAssist Expo Web client, its same-origin API proxy, security boundaries, and the local fallback workflow.

## Deployment Metadata

| Field | Value |
| --- | --- |
| Staging Web URL | `https://pharmassist-web-staging.vercel.app` |
| Build Revision (Git Commit SHA) | Tracked via Vercel Production Deployment Git SHA (`git rev-parse HEAD` on `main`) and shared in each staging release record (PR / Jira S6-14) |
| Frontend Build Output | Static SPA (`dist/`) via Expo Web (`web.output: "single"`) |
| Client API Base (`EXPO_PUBLIC_API_URL`) | `/api` (same-origin relative path) |
| Proxied Staging Backend Target | `https://pharmassist-backend-staging.onrender.com/api/:path*` (configured server-side in `vercel.json`) |

## Expo Web SPA & Vercel Configuration

### `app.json`

`app.json` configures Expo Web to export a single-page static bundle:

```json
"web": {
  "output": "single",
  "favicon": "./assets/images/favicon.png"
}
```

### `vercel.json`

`vercel.json` at the repository root defines the framework mode, build command, output directory, ordered rewrites, and response headers:

```json
{
  "framework": null,
  "buildCommand": "EXPO_PUBLIC_API_URL=/api npx expo export --platform web",
  "outputDirectory": "dist",
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://pharmassist-backend-staging.onrender.com/api/:path*"
    },
    {
      "source": "/((?!api/|_expo/|assets/|favicon\\.ico).*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" }
      ]
    },
    {
      "source": "/_expo/static/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/index.html",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }]
    },
    {
      "source": "/",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }]
    }
  ]
}
```

- **Framework & build command:** `"framework": null` disables Vercel framework auto-detection; `buildCommand` runs `EXPO_PUBLIC_API_URL=/api npx expo export --platform web` and outputs the static bundle into `dist/`.
- **Rewrite order:** `/api/:path*` is declared **before** the SPA fallback so API requests are proxied to the staging backend rather than rewritten to `/index.html`.
- **SPA routing:** `/((?!api/|_expo/|assets/|favicon\.ico).*)` rewrites application routes (such as `/medication-search`, `/health-profile`, and `/medications/[id]`) to `/index.html` on direct navigation and browser refresh (`F5`), while allowing missing static assets under `/_expo/`, `/assets/`, or `/favicon.ico` to return 404 instead of `text/html`.
- **Security & cache headers:** Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin` on `/(.*)`; marks hashed `/_expo/static/*` bundles as `immutable`; sets `Cache-Control: public, max-age=0, must-revalidate` only on `/index.html` and `/` (leaving backend `/api/*` cache headers untouched).
- **Relative API base:** `src/services/api.ts` (`buildApiUrl`) normalizes paths against `EXPO_PUBLIC_API_URL=/api` without duplicating the `/api` prefix.

## Same-Origin Auth, CSRF & Bundle Security

Because `/api/*` is served from the same HTTPS origin (`https://pharmassist-web-staging.vercel.app`) via Vercel rewrites:

- **Session cookie:** Web authentication uses the backend-managed `__Host-pharmassist_session` cookie with `HttpOnly`, `Secure`, `SameSite=Strict`, and `Path=/`.
- **CSRF protection:** State-changing web requests include `credentials: 'include'` and send the backend-provided `X-CSRF-TOKEN` header obtained via `/api/v1/auth/csrf`.
- **No client-side credential storage:** Session identifiers and auth tokens are never stored in `localStorage` or `sessionStorage`.
- **No secrets or backend hostnames in the client bundle:** Only `EXPO_PUBLIC_API_URL=/api` is embedded at build time. Do not place secrets, API keys, or private credentials in `EXPO_PUBLIC_*` environment variables, as Expo inlines them into the exported `dist/` bundle.

## Local Fallback

When the staging deployment is unavailable or when testing web authentication locally against a local Spring Boot backend, use the local HTTPS same-origin proxy:

- **Guide:** [Local web authentication proxy](./local-auth-proxy.md)
- **Script:** `scripts/auth-dev-proxy.mjs` (started with `npm run dev:auth-proxy`)

Summary of the local fallback flow:

1. Start the local Spring Boot backend on `http://localhost:8080` and verify `http://localhost:8080/api/ping`.
2. Create and trust a local development certificate in `dev-certs/` as described in [docs/local-auth-proxy.md](./local-auth-proxy.md).
3. Start Expo Web with `EXPO_PUBLIC_API_URL=https://localhost:8443` on port `8081` (`npm run web -- --port 8081`).
4. Start the local HTTPS reverse proxy with `npm run dev:auth-proxy` (if using a password-protected PFX certificate, set `PHARMASSIST_DEV_PROXY_PFX_PASSWORD` in the same shell beforehand). It listens on `https://localhost:8443`, forwards `/api/*` and `/actuator/*` to `http://localhost:8080`, and forwards all other routes and Expo HMR traffic to `http://localhost:8081`.
5. Open `https://localhost:8443` in the browser so cookie (`__Host-pharmassist_session`) and `X-CSRF-TOKEN` behavior matches the same-origin HTTPS staging topology.

## Build Verification

Run the same production web export locally and verify that no staging backend hostname leaks into the bundle:

```bash
EXPO_PUBLIC_API_URL=/api npx expo export --platform web
grep -rn "onrender.com" dist/
npx tsc --noEmit
```

Expected results:

- `dist/index.html` and static assets are generated without errors.
- `grep -rn "onrender.com" dist/` returns no matches.
- `npx tsc --noEmit` exits with `0`.
