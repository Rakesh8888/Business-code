# SIVA ERP — safe test environment setup

This guide is for the isolated `cloudflare-migration-test` branch and the test Worker only. Do not use the production database, production Worker, or production secrets.

## Recommended low-cost test architecture

- PostgreSQL: create a dedicated Neon test project/database (never reuse a personal or production database).
- Cloudflare: create a Hyperdrive configuration pointing only to that test database.
- Worker: use the existing `siva-billing-erp-test` Worker name.
- CAPTCHA: Cloudflare Turnstile test site key/secret for non-production testing; replace with the site's real keys before public launch.
- OTP: keep WhatsApp OTP disabled until a WhatsApp Business Platform sender and approved authentication template are available. Never replace OTP with a fixed or predictable code in a deployed environment.

## Database setup order

Apply these files in numeric order to the dedicated empty test database only:

1. `database/migrations/001_initial.sql`
2. `database/migrations/002_customer_due_ledger.sql`
3. `database/migrations/003_mobile_whatsapp_otp.sql`
4. `database/migrations/004_restaurant_core.sql`
5. `database/migrations/005_password_mfa.sql`

After migration, configure the Cloudflare Hyperdrive binding named `HYPERDRIVE` on the test Worker. Do not paste database URLs into GitHub files, chat, issues, or logs.

## Test Worker configuration

Required Worker secrets (set through Cloudflare's encrypted secret interface):

- `DEFAULT_TENANT_ID`: UUID of the test tenant created in the test database.
- `OTP_HASH_SECRET`: random secret with at least 32 characters.
- WhatsApp provider secrets only when the approved provider is ready:
  - `WHATSAPP_ACCESS_TOKEN`
  - `WHATSAPP_PHONE_NUMBER_ID`
  - `WHATSAPP_OTP_TEMPLATE`
- `TURNSTILE_SECRET_KEY`: secret key matching the test/public Turnstile site key.

Required Worker variable (public site key; it is safe to expose in browser code):

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`

The app now reads this key at request time through `/api/config/turnstile`; it does not need to be supplied as a GitHub Actions build variable. Keep `TURNSTILE_SECRET_KEY` as an encrypted Worker secret.

The Hyperdrive binding name must be exactly `HYPERDRIVE`. Keep the test database and test Worker isolated from production.

## Verification gates before merge

1. GitHub Actions schema validation, TypeScript check, and Cloudflare build pass.
2. Test Worker deploys with the test Hyperdrive binding.
3. `/api/health` reports database connected.
4. Apply migrations to the test database and create one test tenant plus owner account.
5. Verify tenant A cannot read or change tenant B's customers, products, sales, payments, expenses, reports, or restaurant data.
6. Test password setup, password lockout, OTP expiry/replay/rate limits, CAPTCHA rejection, logout, and session expiry.
7. Run complete purchase → stock → sale → partial payment → due ledger → expense → report workflow.
8. Run restaurant booking/hold/payment-verification/KOT/table-session tests separately.
9. Only after all gates pass should a separate production rollout be planned and explicitly approved.

## Current known boundary

GitHub Actions build success proves that the code compiles and schema guard runs. It does not prove that a real database is connected, that WhatsApp sends OTPs, or that the Worker is deployed. Do not mark the ERP production-ready until the end-to-end gates above pass.
