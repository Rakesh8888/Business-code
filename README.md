# SIVA Billing ERP

Private source repository for Siva Billing ERP.

## Architecture
- Next.js 15, React 19 and TypeScript.
- Cloudflare Workers through OpenNext.
- Neon PostgreSQL through the Cloudflare Hyperdrive binding `HYPERDRIVE`.
- Tenant-scoped business records and Cloudflare Turnstile.

## Authentication implemented in the test branch
- Owner/Admin: registered E.164 mobile number + SMS OTP through TextBee.
- Cashier/Staff: email + password.
- Google Authenticator/TOTP is not part of the intended login flow.
- SMS OTP expires after 5 minutes; verification allows at most 3 incorrect attempts.
- OTP hashes are HMAC-protected; sending is rate-limited by phone and IP.
- Login uses a signed HttpOnly session cookie backed by database session records.

## Existing ERP source modules
- Billing and sales, products, customers and suppliers.
- Purchases and stock movements.
- Partial payments, due ledger and payment history.
- Expenses and date-range sales summary.
- Staff administration and role controls.
- Owner/Admin optional-module controls and feature-change history.
- Read-only activity/audit history.
- Restaurant POS database foundation; this is not a completed restaurant workflow.

## Test environment boundary
- Private repository: `Rakesh8888/Business-code`.
- Test branch: `cloudflare-migration-test`.
- Test Neon branch: `siva-erp-test` (`br-still-flower-be1rf189`).
- Test Worker: `siva-billing-erp-test`.
- Production `main`, production database and production Worker must remain untouched until separately authorized.

## Current known limitations
- The Admin Dashboard page is a read-only overview of existing report, staff, module and audit APIs. It does not implement bill cancellation/refunds, cashier cash closing, or full session monitoring.
- The existing Activity History page shows recorded audit events; it is not a substitute for unimplemented business workflows.
- A successful GitHub Actions run verifies only the checks included in that run. It does not prove deployed Worker configuration, live database connectivity, SMS delivery, role behavior, or end-to-end billing.
- Do not enter real customer or transaction data until the test environment passes the documented verification gates.

## Secrets and privacy
- Keep this repository private.
- Never commit or paste API keys, database URLs, session secrets, OTP secrets, Turnstile secrets, SMS codes, or customer data.
- Keep credentials in the appropriate Cloudflare Worker Secret bindings.
- Do not expose customer or business data to third parties.
