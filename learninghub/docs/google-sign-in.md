> **Legacy integration.** The active student UI uses [Better Auth Core for Google and GitHub](./social-sign-in.md). The Firebase instructions below apply only to older clients.

# Google sign-in for LearningHub students (Firebase Spark — Always Free)

The browser opens Google through the Firebase Web SDK. LearningHub keeps the same student ID, sessions, and progress in PostgreSQL. The Firebase session is memory-only and signs out once the popup returns a token. Existing password users first sign in and select **Settings → Account → Connect Google account** with the same verified email. A matching email alone cannot link accounts. MFA remains required when enabled.

## Deploy on Spark (Free Forever — No Billing Required)

1. In the Firebase console create a **Spark** project, register a **Web app**, and enable **Authentication → Sign-in method → Google**. Select the account owner's support email. Keep billing unlinked. No SMS, Analytics, Firestore, or Cloud Functions are required.
2. In **Authentication → Settings → Authorized domains** add `learninghub-385.pages.dev` and any separately approved production hostname. For local development authorize the exact local hostname (`localhost`, no port or protocol) in a separate test project.
3. Set the following three Render environment variables from the **same** Web app. All three are public client configuration. Restrict the Web API key to the required Firebase Auth APIs. Never paste a private key, service account JSON, OAuth client secret, or user token into these settings.

| Render variable        | Firebase Web configuration |
| ---------------------- | -------------------------- |
| `FIREBASE_PROJECT_ID`  | `projectId`                |
| `FIREBASE_WEB_API_KEY` | `apiKey`                   |
| `FIREBASE_WEB_APP_ID`  | `appId`                    |

4. Deploy the API first. The existing Render startup runs the production Prisma migrations, including the additive `firebase_identities` table. The API must be able to fetch Google public signing certificates over HTTPS. The existing Cloudflare Pages proxy forwards the configuration and authentication calls.
5. Verify `GET /api/v1/auth/firebase/config` returns the expected `projectId` and `authDomain`. When unset it returns `{ "config": null }` and email/password auth stays available. The Firebase SDK chunk (`firebase-auth`) loads **only** on sign-in or account settings after receiving a valid configuration.
6. On a fresh browser session, sign in with a new test account, sign out, then repeat. Verify the same profile, library, and test history.

## API Checks

Both `POST /api/v1/auth/firebase/google` and `POST /api/v1/auth/firebase/link` accept a fresh `idToken` in the JSON body and use the existing `X-Session-ID` and `X-CSRF-Token` headers. Linking also requires an authenticated LearningHub session. The API verifies project, issuer, `RS256` signature, provider (`google.com`), verified email, expiry, and recent `auth_time` (<= 5 min) directly against Google's public X.509 certificates.

## Per-Visitor Rate Limiting Behind Cloudflare Pages (Recommended)

Cloudflare Pages forwards API traffic over Cloudflare egress IPs. To keep rate limits and brute-force protection isolated per real visitor (instead of sharing one egress IP across all users), generate one random 32+ character secret and set it identically as `LEARNINGHUB_PROXY_SECRET` on both **Cloudflare Pages** (Settings → Environment variables, encrypted) and **Render** (`learninghub-express-production`).

- When set, the Pages proxy signs `cf-connecting-ip` with HMAC-SHA256 and a timestamp (`x-lh-client-ip`, `x-lh-proxy-ts`, `x-lh-proxy-sig`), stripping any client-supplied copies.
- Express verifies the signature with `crypto.timingSafeEqual` within a 60-second window and validates the IP with `net.isIP()`.
- When unset, Express safely falls back to `req.ip`.
