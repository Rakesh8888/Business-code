# SIVA Billing ERP — deployment runbook

## Deployment target
Use Cloudflare Workers with OpenNext and Neon PostgreSQL through Cloudflare Hyperdrive. Keep the GitHub repository private.

- Test branch: `cloudflare-migration-test`
- Test Worker name: `siva-billing-erp-test`
- Test Neon branch: `siva-erp-test` (`br-still-flower-be1rf189`)
- Hyperdrive binding name: `HYPERDRIVE`

Do not deploy this test branch to the production Worker. Do not merge the draft PR into `main` without explicit approval.

## Database migrations
Migrations 001–005 have already been applied to the existing Neon test branch. The migration files are:
1. `database/migrations/001_initial.sql`
2. `database/migrations/002_customer_due_ledger.sql`
3. `database/migrations/003_mobile_whatsapp_otp.sql`
4. `database/migrations/004_restaurant_core.sql`
5. `database/migrations/005_password_mfa.sql`

Migration 001 now creates the composite unique index on `sales(id, tenant_id)` before `sale_items` references it. Migration 002 no longer duplicates that index.

Never apply these migrations to production or to an existing database containing unrelated important records.

## Cloudflare test Worker configuration
Create/deploy the Worker only from the test branch after CI passes. Configure:
- Hyperdrive binding `HYPERDRIVE` → the existing Neon test branch only.
- Variable `DEFAULT_TENANT_ID` → the test tenant UUID.
- Variable `NEXT_PUBLIC_TURNSTILE_SITE_KEY` → public Turnstile Site Key.
- Secret `SESSION_SECRET` → strong random value.
- Secret `OTP_HASH_SECRET` → a different strong random value.
- Secret `TURNSTILE_SECRET_KEY` → matching Turnstile secret.

The application reads Cloudflare Worker variables/secrets at request time. Do not add secrets to GitHub source or expose them in browser code.

WhatsApp OTP requires a Meta WhatsApp Business sender, approved Authentication template, and provider credentials. Keep OTP testing blocked until these exist; never use a fixed OTP in a deployed environment.

## First tenant and owner
A test tenant row must be created in the test database, then its UUID must be configured as `DEFAULT_TENANT_ID`. The owner account script is `scripts/create-owner.mjs`. It requires:
- `DATABASE_URL` in a trusted secure environment (or use an approved secure admin path),
- `DEFAULT_TENANT_ID`,
- `OWNER_PHONE` in international E.164 format,
- `OWNER_NAME`,
- optional `OWNER_EMAIL`.

Do not send database URLs, tokens, or OTP secrets through chat. Do not invent the owner's phone/name. Run the script only once after confirming the test tenant.

## End-to-end test gates
- `/api/health` returns HTTP 200 and database connected.
- Turnstile accepts a valid challenge and rejects invalid/missing tokens.
- Login, OTP expiry, replay protection, attempt limits, logout and session expiry work.
- Cross-tenant isolation is verified for every tenant-owned resource.
- Purchase, stock, sale, payment, due ledger, expense and report workflows work with transactional consistency.
- Restaurant reservations reject overlapping active table bookings; order, KOT, waiter-call and table-session flows work.
- Backup and restore are tested before production.

## Current status
The test database migrations are complete. The source migration order has been corrected. Cloudflare Worker deployment, Hyperdrive binding, test tenant, owner account, live CAPTCHA/OTP checks, and end-to-end workflows are still pending. Therefore the ERP is not yet production-ready.
