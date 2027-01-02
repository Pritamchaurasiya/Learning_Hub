# Google and GitHub sign-in

The Express API uses the [Better Auth Core social providers](https://github.com/better-auth/better-auth/tree/main/packages/core/src/social-providers) for OAuth. LearningHub still owns student IDs, session cookies, revocation, MFA and [passkeys](./passkeys.md). There is no second session store or Firebase setup. [Auth.js](https://github.com/nextauthjs/next-auth#readme) recommends Better Auth for new projects.

## Enable a provider

Use separate OAuth apps for local and production environments. Register the exact website callback with each provider. The callback belongs to the frontend, even when the API is hosted on Render.

| Provider                                                           | Production callback                                      | Backend variables                                   |
| ------------------------------------------------------------------ | -------------------------------------------------------- | --------------------------------------------------- |
| [Google web client](https://console.cloud.google.com/auth/clients) | `https://learninghub-385.pages.dev/auth/callback/google` | `LH_GOOGLE_CLIENT_ID` and `LH_GOOGLE_CLIENT_SECRET` |
| [GitHub OAuth app](https://github.com/settings/developers)         | `https://learninghub-385.pages.dev/auth/callback/github` | `LH_GITHUB_CLIENT_ID` and `LH_GITHUB_CLIENT_SECRET` |

1. Set up the provider consent screen and approved test users as needed. Google requests OpenID and email. GitHub requests permission to read the user's email addresses.
2. Set the appropriate pair on the API service only. Keep credentials out of Git, browser bundles, screenshots and logs. The API advertises only providers with both variables present. This check cannot validate the credentials.
3. For a custom domain, set `LH_OAUTH_ORIGIN` to the exact HTTPS site origin and update both callback URLs and CORS. For local tests use `http://localhost:3000`. Use the same site for the frontend and API using the existing Pages proxy. Preserve Origin, cookies and CSRF headers. Send both callback paths to the SPA, avoid caching them and redact query strings from request logs.
4. Use an up-to-date Node 22 LTS or later. Run the production migration workflow after review and backup. Deploy the API before the SPA. The additive migration creates `student_social_identities` and `social_challenges`.
5. Check `GET /api/v1/auth/social/providers` and test each enabled provider in a new browser session. Removing a credential pair disables that provider. Existing sessions remain governed by LearningHub. Leave both tables in place on rollback.

## Student flows to verify

- On first use with a new verified address, choose a backup password within five minutes. Account creation and identity linking use a single database write. No account is created on cancellation.
- For an existing email, sign in first. Open **Settings → Account & Password → Connected accounts**. Confirm the current password and choose the provider account with the matching verified email. A matching address alone cannot grant access.
- Sign out and return with the linked account. Check the student ID, saved progress and MFA challenge. An unavailable or cancelled provider must leave password sign-in usable.
- Disconnect in Settings using the current password. The student can also revoke access at the provider. Resetting a forgotten password removes the local social links and passkey.
- Try a second tab or an expired return. Each attempt lasts five minutes and is single use. Starting another flow replaces the pending cookie. Start over in the original tab if needed.

The API binds the authorization code to the chosen provider, browser, state and PKCE verifier. Google ID tokens must pass signature, issuer, audience, expiry and nonce verification. GitHub must report a verified email for the returned profile. The API stores a provider subject and student ID. It does not retain provider access or refresh tokens. Expired challenges are removed on subsequent sign-in starts.
