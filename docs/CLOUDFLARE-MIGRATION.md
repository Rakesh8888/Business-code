# Cloudflare Workers migration test

This branch is an isolated migration test. The production `main` branch and current preview deployment are unchanged. The repository remains private.

## Adapter and build

- Existing application: Next.js 15 App Router.
- Adapter: `@opennextjs/cloudflare`; retain the existing Next.js application and its features.
- Next.js config: `next.config.js`.
- Worker entry: `.open-next/worker.js`.
- Wrangler config: `wrangler.jsonc`.
- Build: `npm run cf:build`.
- Local Workers preview: `npm run cf:preview`.
- Deploy command: `npm run cf:deploy`. Do not run until the account, secrets, database and preview checks are ready.

## Free bot protection: Cloudflare Turnstile

The sign-in flow uses Cloudflare Turnstile for SMS OTP requests and email/password login. The browser token is verified by the server against Cloudflare Siteverify; a missing server secret or failed verification blocks those requests (fail closed). OTP verification uses a short-lived, one-time challenge with attempt limits and does not reuse the CAPTCHA token.

Setup is still required in the Cloudflare dashboard before login can work:

1. In Cloudflare, open Turnstile and create a widget for the exact test hostname. Choose the Managed mode and allow only the test hostname.
2. Copy the **Site Key** into the build environment as `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. This is a public key and is used by the browser.
3. Add the **Secret Key** as an encrypted Worker secret named `TURNSTILE_SECRET_KEY`. Never put this secret in GitHub source, a `NEXT_PUBLIC_*` variable, or browser code.
4. Rebuild and deploy only the isolated test Worker after the database and other required secrets are ready.
5. Test both sending an OTP and verifying an OTP. Requests without a valid CAPTCHA token must be rejected.

Turnstile has a free plan. CAPTCHA is an extra bot barrier, not a complete DDoS defence; retain server-side rate limits and Cloudflare's edge security protections.

## Password + OTP two-factor authentication

Authentication roles are deliberately separate:
- Owner/Admin: registered mobile number + SMS OTP. The SMS gateway is TextBee; `TEXTBEE_API_KEY` is required, `TEXTBEE_DEVICE_ID` is optional in code, and `TEXTBEE_BASE_URL` may override the default API base. OTPs are hashed, expire after five minutes, and have attempt and send-rate limits.
- Cashier/Staff: email + password. Owner/Admin password login is rejected and directs them to the SMS OTP flow.
- Turnstile is checked before SMS OTP requests and email/password login.

Password hashes use PBKDF2-SHA256 with a unique random salt; passwords are not stored as plain text. Five incorrect password attempts trigger a 15-minute lock. Required server-side configuration includes `SESSION_SECRET`, `SECURITY_ENCRYPTION_KEY`, `DEFAULT_TENANT_ID`, `TEXTBEE_API_KEY`, and Turnstile secret configuration. Never place these values in Git or client-side variables. Verify first-login password setup against the actual test database before onboarding existing users.

## HTTPS / SSL and browser security headers

The app sends HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy and Permissions-Policy headers. These headers do not issue or install a TLS certificate.

For the Cloudflare-hosted `workers.dev` or `pages.dev` hostname, Cloudflare provides HTTPS automatically. For a custom domain, add and activate the domain in Cloudflare, verify Universal SSL is active for the hostname, and enable **Always Use HTTPS** in SSL/TLS → Edge Certificates. Keep TLS 1.2 or newer enabled. If traffic is proxied to a separate origin server, use **Full (strict)** only after that origin has a valid certificate. Do not enable HSTS preload or includeSubDomains until every affected hostname is confirmed HTTPS-ready.

The Cloudflare dashboard settings and certificate status still need to be checked by an account administrator; a code commit cannot activate a certificate or change account-level SSL settings.

## PostgreSQL and Hyperdrive

The app currently uses the `postgres` npm package in `src/lib/db.ts` and expects `DATABASE_URL`. The health route uses the Node.js runtime. A Cloudflare Worker deployment does not create a database or automatically supply a database connection.

Required before connecting the app:

1. Create a separate PostgreSQL database for this test environment. Do not use a database with real customer data.
2. In the Cloudflare account, create a Hyperdrive configuration pointing to that test database. Keep its connection string private.
3. Add the resulting Hyperdrive binding to the Worker configuration, for example:

```jsonc
"hyperdrive": [
  {
    "binding": "HYPERDRIVE",
    "id": "CLOUDFLARE_HYPERDRIVE_CONFIG_ID"
  }
]
```

4. The database adapter now reads `env.HYPERDRIVE.connectionString` through `getCloudflareContext()` in Cloudflare and falls back to `DATABASE_URL` for local development. It creates a request-scoped Postgres.js client for Worker requests, disables type introspection, and keeps prepared statements enabled.
5. The project uses Postgres.js `3.4.7`, which meets Cloudflare Hyperdrive's documented minimum `3.4.5`. Keep `prepare: true`; Cloudflare warns against `prepare: false` with Hyperdrive. Do not assume a passing package build proves a working database connection.
6. Set `SESSION_SECRET` and any tenant defaults as encrypted Worker secrets or server-side variables. Never put secrets in Git, client-side variables, or this document.
7. Apply SQL migrations 001-019 in numerical order only to the dedicated test database. Migration 018 creates central subscriptions, shop entitlements, payment-reference records and audit events. Migration 019 requires trial subscriptions to have an expiry date. Platform subscription APIs are not usable until migration 018 is applied. Existing shops without a subscription retain the prior optional-feature behavior.
8. Test health, Owner/Admin SMS OTP, Cashier email/password, product creation, stock updates, billing, partial payments, due collection, cashier shift close, platform subscription entitlements and reports against that isolated database.

No Hyperdrive ID, database URL, Cloudflare account binding or tenant secret is present in this branch yet. These cannot safely be fabricated. The adapter code is prepared to consume the binding, but it is not operational until a real Hyperdrive ID and dedicated test database are configured and the Worker database connection is verified.

## GitHub Actions checks

The Cloudflare workflow runs dependency audit, schema validation, security checks, API route access checks, billing regression checks, TypeScript checking and the OpenNext Cloudflare build. The Test Worker workflow then deploys only to the isolated test Worker and checks that protected APIs reject unauthenticated requests. A green build proves packaging compatibility only; it does not prove that migrations are applied, database connectivity works, SMS delivery succeeds, or the complete user workflows are correct.

## Deployment gate

Do not merge this branch into `main` or deploy to a public production URL until:
- Cloudflare build and preview both pass.
- Hyperdrive is configured for a separate test database.
- Required secrets are configured outside Git.
- Database migrations and end-to-end tests pass.
- Authentication, tenant isolation and payment ledger behavior are verified.

Vercel Hobby is not the selected production host. Cloudflare remains the intended hosting platform for this ERP.
