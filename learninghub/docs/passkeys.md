# Student passkeys

Students create an account with email and password. After signing in, open **Settings → Account & Password → Passkey**, confirm the current password and select **Create passkey**. The device asks for verification. On the next visit choose **Continue with a passkey**. Two-factor verification still follows when enabled.

Each student can register one discoverable credential. A password manager may sync it across devices. To replace it, remove it in Settings first. Removing it invalidates all synced copies on the server. Delete the obsolete entry from the password manager separately. Password reset also invalidates the credential. On a lost or incompatible device, use the email form and the existing password recovery flow.

## Deployment

- Use Node 22 or later. Run the existing production migrations with `npm run db:migrate:production` in `learninghub/backend` before serving the new routes. Deploy the API before the frontend.
- The production origin defaults to `https://learninghub-385.pages.dev`. For a different domain set `PASSKEY_ORIGIN` to the exact HTTPS frontend origin and allow that origin in CORS. The API proxy must preserve Origin and X-Session-ID. Previews have their own origin. Changing the hostname requires enrolling again on the new domain.
- Keep the two new tables during rollback. The earlier API ignores them. Revoke credentials before retiring a relying party domain.
- The browser and server use [SimpleWebAuthn](https://github.com/MasterKale/SimpleWebAuthn) under MIT. PostgreSQL stores the credential ID, public key, signature counter and short-lived challenges. No biometric data or private key is sent to LearningHub. No SMS, WhatsApp, Firebase or paid identity service is required.
- OpenWA-OTP was evaluated for messaging. Its [README](https://github.com/UmangSattawan/OpenWA-OTP) warns of bans with the unofficial transport. The official Meta integration needs a separate business setup and may incur delivery charges.

## Verification

Use a disposable PostgreSQL database with production migrations, a local API on port 5000 and Vite at http://localhost:3000. Run this from the frontend directory with Playwright Chromium installed.

```sh
PASSKEY_E2E=1 npx playwright test --project=chromium --no-deps passkey.spec.ts
```

The test creates a local student, uses Chromium's virtual authenticator, checks the session identity, rejects replay, removes the credential and verifies password fallback. Check a physical phone separately before rollout.
