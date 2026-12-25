# Siva Billing ERP — deployment runbook

## Scope and deployment boundary

This runbook applies only to Siva Billing ERP.

- Development branch: `cloudflare-migration-test`
- Test Worker: `siva-billing-erp-test`
- Test Neon project: `flat-wave-81453268`
- Test Neon branch: `br-still-flower-be1rf189`
- Hyperdrive binding: `HYPERDRIVE`

CRM, Restaurant POS, Fashion POS/hardware and Pharmacy POS are separate products. Do not deploy or include their application modules in this ERP repository.

Do not merge the draft PR into `main), alter Production resources, or deploy the Production Worker without separate explicit authorization.

## Runtime configuration

Configure the Test Worker only:
- `HYPERDRIVE` → isolated Test Neon branch.
- `DEFAULT_TENANT_ID` → synthetic test tenant UUID.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` → public site key for the test hostname.
- Secrets: `SESSION_SECRET`, `SECURITY_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`, `TEXTBEE_API_KEY`.
- Optional TextBee variables: `TEXTBEE_DEVICE_ID`, `TEXTBEE_BASE_URL`.

Never print secret values or store them in source control. Confirm binding names/types only. Do not reuse Production credentials in Test.

## Authentication configuration

Owner/Admin login uses registered mobile + SMS OTP through TextBee, with Turnstile. Cashier/Staff login uses email + password, with Turnstile. SMS provider acceptance is not proof of handset delivery. Do not send a live SMS test without explicit authorization because provider use may incur cost.

## Database migrations

Migration files are in `database/migrations/`. Apply them in numeric order to the isolated Test database only, after reviewing the current schema and confirming which migrations have already been applied. The repository does not rely on blindly replaying all migration files against an existing database.

Historical migration 004 is retained for migration-history compatibility. Migration 013 removes Restaurant POS tables; migration 025 removes the leftover Restaurant POS feature key and audit entries. The Test database currently has no Restaurant-named tables and no Restaurant feature flag in the inspected tenant. Do not delete unrelated ERP tables or Trace360 terminal provenance.

Do not run destructive migrations against Production. For an existing database, verify the exact schema and current data before applying a migration.

## CI and Test Worker release gates

The Test Branch workflow should run:
1. Dependency audit.
2. Database schema checks.
3. Security and API-route access checks.
4. Core billing regression checks.
5. TypeScript validation.
6. Standard Next.js build.
7. Cloudflare/OpenNext build.
8. Test Worker deployment.
9. Test Worker and PostgreSQL health.
10. Unauthenticated API protection.
11. Authenticated Owner/Admin/Manager/Cashier role checks.
12. Authenticated module CRUD E2E.
13. Authenticated cashier billing E2E.
14. Real-browser smoke test.
15. Temporary test-session cleanup.

A skipped test is not a pass. A successful deployment does not mean every module has passed end-to-end testing. See the current GitHub Actions run for the actual result.

## Required acceptance tests before production

- Owner/Admin SMS OTP flow, expiry, replay protection and rate limits (live SMS only after authorization).
- Cashier/Staff password login, lockout and logout.
- Role permissions and cross-tenant isolation.
- Customer, supplier, product, purchase, expense and staff CRUD.
- Sale, payment ledger, customer due, cancellation, refund, inventory restoration.
- Cashier shift opening/closing and reconciliation.
- Branch stock transfer and Trace360 invoice-to-print/verification.
- Feature entitlement and subscription controls.
- Database backup and restore drill.
- Manual review of all known limitations and documentation.

## Current status

Use [GitHub Actions](https://github.com/Rakesh8888/Business-code/actions) for the current Test Branch status. Historical passing runs are not proof that the latest commit is passing. Production remains a separate release requiring explicit authorization.
