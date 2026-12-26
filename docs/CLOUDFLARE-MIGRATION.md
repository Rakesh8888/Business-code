# Siva Billing ERP — Cloudflare Test Worker

## Scope

This document describes the isolated Cloudflare deployment for Siva Billing ERP only. CRM, Restaurant POS, Fashion POS/hardware and Pharmacy POS are separate products and must not be bundled into this repository.

- Development branch: `cloudflare-migration-test`
- Worker: `siva-billing-erp-test`
- URL: https://siva-billing-erp-test.sivaramtotti.workers.dev
- Database: Neon PostgreSQL Test branch `br-still-flower-be1rf189`
- Hyperdrive binding: `HYPERDRIVE`

Production `main`, Production Worker, database, secrets and DNS remain outside this workflow.

## Application build

- Next.js 15 App Router, React 19, TypeScript.
- Adapter: `@opennextjs/cloudflare`.
- Worker entry generated at `.open-next/worker.js`.
- Wrangler configuration: `wrangler.jsonc`.
- Standard build: `npm run build`.
- Cloudflare build: `npm run cf:build`.
- Local preview: `npm run cf:preview`.
- Deploy: the protected Test Worker GitHub Actions workflow. Do not manually deploy Production.

## Test Worker configuration

The Test Worker requires:
- `HYPERDRIVE` binding connected only to the isolated Neon Test branch.
- `DEFAULT_TENANT_ID` for the synthetic test tenant.
- `SESSION_SECRET`, `SECURITY_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`, `TEXTBEE_API_KEY` as Worker Secrets.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` as a public build-time variable.
- Optional TextBee `TEXTBEE_DEVICE_ID` and `TEXTBEE_BASE_URL`.

Never expose secret values or put them in Git. CI verifies the database through the Test Worker's health endpoint; a passing local build alone does not prove Hyperdrive connectivity.

## Turnstile

Turnstile protects SMS OTP requests and Cashier/Staff email-password login. Configure a widget for the exact Test hostname:
1. Use the public Site Key as `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
2. Store the Secret Key as Worker Secret `TURNSTILE_SECRET_KEY`.
3. Keep server-side rate limiting enabled.
4. Verify invalid/missing CAPTCHA tokens are rejected.

Turnstile is an anti-bot control, not a complete DDoS defence.

## Authentication and SMS provider

- Owner/Admin: registered mobile + SMS OTP via TextBee + Turnstile.
- Cashier/Staff: email + password + Turnstile.
- OTP: six digits, five-minute expiry, one-time use, maximum three incorrect attempts, rate-limited by phone and IP.
- Passwords: salted PBKDF2-SHA256 hashes.
- Sessions: signed HttpOnly cookies, database-backed records, four-hour idle expiry and twelve-hour absolute expiry.

TextBee configuration requires `TEXTBEE_API_KEY`; device ID and base URL are optional. Provider HTTP acceptance does not prove handset delivery. Do not send a live SMS test without explicit authorization and cost review.

## PostgreSQL and Hyperdrive

The application uses Postgres.js through `src/lib/db.ts`. In Cloudflare it reads the `HYPERDRIVE` binding; local development may use `DATABASE_URL`. Keep the Test Worker bound only to the isolated Test database.

The deployed Test Worker has previously passed its PostgreSQL health check. Re-run the full Test Worker workflow after relevant source or environment changes. Do not copy the Test database URL or privileged credentials into source control.

## Database migrations

Migration files are in `database/migrations/` and must be reviewed in numeric order. Do not blindly replay the entire directory against an existing database.

- Migration 004 is historical and retained for migration-history safety.
- Migration 013 removes Restaurant POS tables.
- Migration 020 adds ERP Trace360 foundations. Trace360 terminal records are invoice provenance, not a Restaurant/Fashion/Pharmacy POS application.
- Migration 025 removes the legacy Restaurant feature key and related audit rows.
- Migration 025 was applied to the isolated Test Neon branch on 2026-12-25; its feature-key constraint was verified to exclude `restaurant`.

Never apply Test migrations to Production.

## Production database preparation — 2026-12-26

- Production Neon default branch: `br-icy-credit-be9xhg5w` (`SIVA-ERP`).
- A separate preflight branch was created from the Production default branch: `br-raspy-sound-bey82hzz` (`siva-erp-production-preflight-20261226`).
- Migrations 001-003 and 005-027 were applied to the preflight branch and then to the Production default branch. Migration 004 was intentionally skipped because it is the historical Restaurant POS schema; migration 013 removes Restaurant POS objects and migration 025 removes the legacy Restaurant feature flag.
- Schema verification after migration: 54 public tables/views and 9 Neon Auth tables; required ERP tables (tenants, users, sales, products, branch_inventory, gst_financial_years, loyalty_stamp_tiers) exist; no Restaurant POS tables remain.
- The preflight and Production schemas compare with no diff after the migration run.
- The Production default branch currently has zero ERP tenants/users/sales/products. Existing Neon Auth tables were preserved.
- Hyperdrive `siva-erp-db-prod` now has SQL caching disabled and points to the Production default branch.
- IMPORTANT: the active Worker `siva-billing-erp` is still bound to Hyperdrive `siva-erp-db`, whose origin points to the Test branch. Do not switch this binding until Production Worker secrets, owner/tenant bootstrap, and authenticated production smoke tests are configured and verified.
- The preflight branch is retained as a schema checkpoint. Its temporary compute was suspended after verification.
- No Production Worker code deployment or DNS change was performed.

## CI / deployment checks

The protected workflow runs dependency audit, schema/security/API route guards, core billing regression, TypeScript, Next.js build, Cloudflare build, Test Worker deployment, database health, unauthenticated route protection, authenticated role matrix, module E2E, cashier billing E2E, session cleanup and browser smoke.

A green build is not equivalent to a green runtime E2E. Failed and skipped tests must remain clearly identified. See [current GitHub Actions runs](https://github.com/Rakesh8888/Business-code/actions).

## Known external and incomplete checks

- Real SMS handset delivery requires a permitted provider test and may incur cost.
- UPI/bank settlement requires an external provider/bank test; local payment records are not settlement evidence.
- Cross-tenant adversarial tests require a second synthetic tenant and test session; the current Test database contains one tenant.
- Backup/restore has not been drilled. Use a disposable isolated branch and confirm cost/retention implications before any restore work.
- Automatic movement of Legal Hold records to archive storage and provider billing ingestion are not implemented.
- Full authenticated Trace360 sale-to-print browser verification remains a release gate.

## Release gate

Do not merge `cloudflare-migration-test` into `main` or deploy Production until all required authenticated workflows, security checks, cross-tenant tests, backup/restore review and external dependencies have been verified and separately approved.
