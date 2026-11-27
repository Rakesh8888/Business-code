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

The sign-in screen uses Cloudflare Turnstile before both WhatsApp OTP requests and OTP verification. The browser token is verified by the server against Cloudflare Siteverify; a missing server secret or failed verification blocks the request (fail closed). CAPTCHA tokens are single-use, so the widget is refreshed after each attempt.

Setup is still required in the Cloudflare dashboard before login can work:

1. In Cloudflare, open Turnstile and create a widget for the exact test hostname. Choose the Managed mode and allow only the test hostname.
2. Copy the **Site Key** into the build environment as `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. This is a public key and is used by the browser.
3. Add the **Secret Key** as an encrypted Worker secret named `TURNSTILE_SECRET_KEY`. Never put this secret in GitHub source, a `NEXT_PUBLIC_*` variable, or browser code.
4. Rebuild and deploy only the isolated test Worker after the database and other required secrets are ready.
5. Test both sending an OTP and verifying an OTP. Requests without a valid CAPTCHA token must be rejected.

Turnstile has a free plan. CAPTCHA is an extra bot barrier, not a complete DDoS defence; retain server-side rate limits and Cloudflare's edge security protections.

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
7. Apply SQL migrations only to the new, empty test database.
8. Test health, login, product creation, stock updates, billing, partial payments, due collection and reports against that isolated database.

No Hyperdrive ID, database URL, Cloudflare account binding or tenant secret is present in this branch yet. These cannot safely be fabricated. The adapter code is prepared to consume the binding, but it is not operational until a real Hyperdrive ID and dedicated test database are configured and the Worker database connection is verified.

## GitHub Actions checks

The Cloudflare workflow runs schema validation, TypeScript checking and the OpenNext Cloudflare build. The existing ERP source workflow separately checks the normal Next.js build. A green build proves packaging compatibility only. It does not prove database connectivity, authentication correctness, or production readiness.

## Deployment gate

Do not merge this branch into `main` or deploy to a public production URL until:
- Cloudflare build and preview both pass.
- Hyperdrive is configured for a separate test database.
- Required secrets are configured outside Git.
- Database migrations and end-to-end tests pass.
- Authentication, tenant isolation and payment ledger behavior are verified.

Vercel Hobby is not the selected production host. Cloudflare remains the intended hosting platform for this ERP.
