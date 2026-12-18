# Local web authentication proxy

The authentication contract requires one HTTPS browser origin for the Expo client and backend.
This temporary client-side proxy listens at `https://localhost:8443`, sends `/api/*` and
`/actuator/*` to Spring Boot at `http://localhost:8080`, and sends other paths plus Expo's HMR
websocket traffic to `http://localhost:8081`.

The proxy does not change backend CORS or CSRF settings, rewrite authentication headers, or inspect
cookies. The browser talks to one origin, so the web session remains an HttpOnly, Secure,
SameSite=Strict cookie; state-changing calls continue to use the backend-provided
`X-CSRF-TOKEN`. The private development certificate is local-only and must not be committed.

## 1. Create and trust a localhost development certificate

Run PowerShell as the same Windows user who will use the browser and client. These commands create a
certificate for `localhost`, trust the public certificate in that user's certificate store, and
export its private key to the ignored `dev-certs` directory:

```powershell
Set-Location C:\Projects\pharmassist-client
New-Item -ItemType Directory -Force dev-certs | Out-Null
$cert = New-SelfSignedCertificate `
  -DnsName localhost `
  -CertStoreLocation Cert:\CurrentUser\My `
  -FriendlyName "PharmAssist local auth proxy" `
  -KeyAlgorithm RSA `
  -KeyLength 2048 `
  -KeyExportPolicy Exportable `
  -NotAfter (Get-Date).AddDays(30)
$pfxPassword = Read-Host "Choose a temporary PFX password" -AsSecureString
Export-PfxCertificate `
  -Cert $cert `
  -FilePath "$PWD\dev-certs\localhost.pfx" `
  -Password $pfxPassword | Out-Null
Export-Certificate `
  -Cert $cert `
  -FilePath "$PWD\dev-certs\localhost.cer" | Out-Null
Import-Certificate `
  -FilePath "$PWD\dev-certs\localhost.cer" `
  -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
$env:PHARMASSIST_DEV_PROXY_PFX = "$PWD\dev-certs\localhost.pfx"
$env:PHARMASSIST_DEV_PROXY_PFX_PASSWORD =
  [System.Net.NetworkCredential]::new("", $pfxPassword).Password
```

Keep the two environment variables set in the PowerShell window that runs the proxy. The temporary
PFX password is only for this local key; do not reuse an account password.

## 2. Start the three local processes

Confirm Spring Boot is running on port 8080 and responding to `http://localhost:8080/api/ping`.
Then use three PowerShell windows:

**Window 1 — Expo web:** start Expo with the API base set to the HTTPS proxy origin. The variable
overrides the `.env` value only for this command session and does not change production settings.
Stop any existing Expo process on port 8081 first, then start this one so the client bundle uses the
proxy origin.

```powershell
Set-Location C:\Projects\pharmassist-client
$env:EXPO_PUBLIC_API_URL = "https://localhost:8443"
npm run web -- --port 8081
```

**Window 2 — HTTPS reverse proxy:** use the certificate variables from step 1 (or set them again
using the same paths and password in this window).

```powershell
Set-Location C:\Projects\pharmassist-client
$env:PHARMASSIST_DEV_PROXY_PFX = "$PWD\dev-certs\localhost.pfx"
$pfxPassword = Read-Host "Temporary PFX password" -AsSecureString
$env:PHARMASSIST_DEV_PROXY_PFX_PASSWORD =
  [System.Net.NetworkCredential]::new("", $pfxPassword).Password
npm run dev:auth-proxy
```

**Window 3 — test the local routes:**

```powershell
curl.exe --fail https://localhost:8443/api/ping
curl.exe -i https://localhost:8443/api/v1/auth/me
```

The first request should return the backend ping response. The second should return the backend's
expected `401` with `Access-Control-Allow-Origin` no longer required: it is a same-origin browser
request. Do not use `curl.exe -k` for browser testing; trust the local certificate instead.

## Browser testing

Open **https://localhost:8443**. Do not open the Expo server on port 8081 or point the client at
port 8080 during web authentication testing; those create separate origins and do not test the
documented cookie/CSRF deployment.

Use synthetic accounts only. In browser developer tools, verify the session cookie is named
`__Host-pharmassist_session`, is HttpOnly, Secure, SameSite=Strict, Path `/`, and is not readable
from JavaScript. Verify `/api/v1/auth/csrf` succeeds and state-changing authentication calls send
`X-CSRF-TOKEN`. No session ID should appear in JavaScript storage or JSON.

The local proxy uses HTTPS between the browser and the proxy and HTTP on the loopback-only hop to
the local Spring process. It is for local development only, not a production topology. Production
must use the backend team's approved HTTPS reverse-proxy/origin arrangement. If the backend
deployment requires end-to-end TLS at the Spring process or rejects the forwarded local `Host`,
coordinate the supported local proxy/forwarded-header behavior with the backend developer; do not
weaken the cookie, CORS, or CSRF policy.

## Cleanup

Stop Expo and the proxy with `Ctrl+C`. Remove only this development certificate from the current
user trust stores after testing:

```powershell
Remove-Item "Cert:\CurrentUser\Root\$($cert.Thumbprint)" -ErrorAction SilentlyContinue
Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)" -ErrorAction SilentlyContinue
Remove-Item -LiteralPath C:\Projects\pharmassist-client\dev-certs\localhost.pfx
Remove-Item -LiteralPath C:\Projects\pharmassist-client\dev-certs\localhost.cer
```
