# Cloudflare Workers migration test

This branch is an isolated migration test. The production `main` branch and current preview deployment are unchanged.

## Adapter
- Existing application: Next.js 15 App Router.
- Adapter: `@opennextjs/cloudflare` (maintain the existing Next.js app; do not replace it with a new app).
- Worker entry: `.open-next/worker.js`.
- Wrangler config: `wrangler.jsonc`.
- Build: `npm run cf:build`.
- Local Workers preview: `npm run cf:preview`.
- Deploy command: `npm run cf:deploy` (do not run until account, secrets, database connectivity and preview tests are ready).

## Database compatibility gate
The application currently uses the `postgres` npm package in `src/lib/db.ts` and expects `DATABASE_URL`. The health route is explicitly configured with the Node.js runtime. Cloudflare Workers deployment alone does not provision a PostgreSQL database or make the existing database connection ready.

Before any live deployment:
1. Provision a dedicated PostgreSQL database for this ERP test environment.
2. Configure Cloudflare Hyperdrive to connect to that database.
3. Update the server-side database adapter to read the Hyperdrive connection string using the OpenNext Cloudflare context, while preserving local development support.
4. Add the Hyperdrive binding to `wrangler.jsonc`; never commit credentials or connection strings.
5. Add `SESSION_SECRET` and tenant configuration as encrypted Worker secrets/variables.
6. Run migrations only against the new empty test database.
7. Verify health, login, billing, stock, partial payments, due collection and reports in a non-production test environment.

Do not point this branch at the existing Vercel environment or any database containing real customer data.

## Build workflow
GitHub Actions runs schema validation, TypeScript checking and the OpenNext Cloudflare build on pushes to `cloudflare-migration-test`. A green build proves packaging compatibility only. It does not prove database connectivity, authentication correctness, or production readiness.

## Deployment gate
Do not merge this branch into `main` or deploy to a public production URL until the Cloudflare build passes, Hyperdrive is configured, all required secrets are set, and end-to-end tests pass.
