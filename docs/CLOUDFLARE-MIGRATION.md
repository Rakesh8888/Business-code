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
