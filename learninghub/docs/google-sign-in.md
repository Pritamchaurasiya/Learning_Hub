# Google sign-in for LearningHub students

The browser opens Google through the Firebase Web SDK. LearningHub keeps the same student ID, sessions and progress in PostgreSQL. The Firebase session is memory-only and signs out once the popup returns a token. Existing password users first sign in and select **Settings → Account → Connect Google account** with the same verified email. A matching email alone cannot link accounts. MFA remains required when enabled.

## Deploy on Spark

1. In the Firebase console create a Spark project, register a Web app and enable Authentication → Sign-in method → Google. Select the account owner's support email. Keep billing unlinked. No SMS, Analytics, Firestore or Cloud Functions are required.
2. In Authentication → Settings → Authorized domains add `learninghub-385.pages.dev` and any separately approved production hostname. For development authorize the exact local hostname in a separate test project.
3. Set the following three Render variables from the **same** Web app. All three are public client configuration. Restrict the Web key to the required Firebase APIs. Never paste a private key, service account JSON, OAuth client secret or user token into these settings.

| Render variable | Firebase Web configuration |
| --- | --- |
| `FIREBASE_PROJECT_ID` | `projectId` |
| `FIREBASE_WEB_API_KEY` | `apiKey` |
| `FIREBASE_WEB_APP_ID` | `appId` |

4. Deploy the API first. The existing Render startup runs the production Prisma migrations, including the additive `firebase_identities` table. The API must be able to fetch Google public signing certificates over HTTPS. The existing Pages proxy forwards the configuration and authentication calls.
5. Verify `GET /api/v1/auth/firebase/config` returns the expected project and auth domain. When unset it returns a null config and password access stays available. The SDK loads only on sign-in or account settings after receiving a valid configuration.
6. On a fresh browser session, sign in with a new test account, sign out, then repeat. Verify the same profile, library and test history. For a password account verify the link prompt, explicit linking, mismatched-email rejection and the MFA challenge. Check pop-up cancellation, blocked pop-ups and a protected deep link.

## API checks

Both `POST /api/v1/auth/firebase/google` and `POST /api/v1/auth/firebase/link` take a fresh `idToken` in the JSON body and use the existing session ID and CSRF headers. Linking also requires an authenticated LearningHub session. The API validates the project, issuer, signature, provider, verified email, identity, expiry and recent authentication. A token must be from a Google login within five minutes. The backend uses Google's public keys and does not perform an Admin SDK revocation lookup. Existing LearningHub sessions use the usual session controls.

To disable new Google sign-ins remove the three variables and redeploy the API. Retain the identity table and project. Ensure Google-only users have an alternative sign-in method before a planned shutdown. Replacing a Firebase project changes the identity namespace.

- [Firebase Web sign-in](https://firebase.google.com/docs/auth/web/google-signin)
- [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Spark pricing](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
