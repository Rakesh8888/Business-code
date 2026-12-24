# SIVA Billing ERP

Private source repository for Siva Billing ERP.

## Architecture
- Next.js 15, React 19 and TypeScript.
- Cloudflare Workers through OpenNext.
- Neon PostgreSQL through the Cloudflare Hyperdrive binding `HYPERDRIVE`.
- Tenant-scoped business records and Cloudflare Turnstile.

## Authentication and security
- Owner/Admin: registered mobile number + SMS OTP through TextBee.
- Cashier/Staff: email + password.
- Google Authenticator/TOTP enrollment is not part of the intended sign-in flow.
- SMS OTP expires after five minutes; verification allows at most three incorrect attempts.
- OTP hashes are HMAC-protected and sending is rate-limited by phone and IP.
- Login uses a signed HttpOnly session cookie backed by database session records.
- Explicit login and logout events are written to the audit log. Automatic expiry or browser closure is not counted as a user logout.
- Owner/Admin can view active sessions; the current session screen is read-only and does not remotely revoke another user's session.

## ERP modules present in the Test Branch
- Billing and sales, products, customers and suppliers.
- Purchases, stock movements and branch inventory.
- Partial payments, customer due ledger and payment history.
- Expenses and date-range sales reports.
- Staff administration, role controls and optional-module settings.
- Owner/Admin bill cancellation with a required reason, stock restoration and audit attribution.
- Owner/Admin refund recording with amount limits, reason, actor and timestamp.
- Cashier shift opening and daily closing with expected-vs-counted cash variance.
- Cashier performance reports: successful login/logout counts, daily login counts, bills created, sales totals, cancelled-bill attribution and shift history.
- Read-only activity/audit history.
- Owner/Admin Legal Hold & Extended Storage Cost Manager: annual-return due date to 72-month GST deadline, case-scoped record references, final-disposal + one-year deadline calculation, overlapping-hold release checks, storage-cost ledger, cost-basis report and CA CSV export.
- Trace360 bill verification and locally generated receipt QR code / print view.

## Test environment boundary
- Private repository: `Rakesh8888/Business-code`.
- Test branch: `cloudflare-migration-test`.
- Test Neon branch: `siva-erp-test` (`br-still-flower-be1rf189`).
- Test Worker: `siva-billing-erp-test`.
- Production `main`, production database, production Worker, production secrets and DNS remain out of scope until separately authorized.

## Verification status
- Latest full Test Worker validation passed on application commit `f9d68c806fd2a704083cbc3343766cd14ff536be` (GitHub Actions run [51049582216](https://github.com/Rakesh8888/Business-code/actions/runs/51049582216)).
- The run passed dependency audit, schema/security/API checks, 108 billing regression assertions, TypeScript, Next.js build, Cloudflare build/deployment, PostgreSQL health, unauthenticated API protection and real-browser smoke.
- The authenticated role matrix and cashier billing E2E were skipped because isolated Owner/Cashier/Admin/Manager test-session cookies were not configured. A green workflow status does not mean these skipped tests passed.
- The isolated test database currently has no sales, refunds, payments or cashier shifts, so actual cashier billing/cash-closing runtime behavior is not yet proven.
- Authenticated Trace360 sale-to-print, real SMS delivery, external UPI settlement and backup/restore drills remain unverified. A UPI ledger entry is not proof of bank settlement.
- Restaurant POS is not a complete operational workflow; do not describe it as production-ready.

## Secrets, privacy and release safety
- Keep this repository private.
- Never commit or paste API keys, database URLs, session secrets, OTP secrets, Turnstile secrets, SMS codes, cookies or customer data.
- Keep credentials in the appropriate Test Worker Secret bindings or GitHub Actions `test` environment secrets.
- Never use real customer or production transaction data in automated tests.
- Keep application changes on `cloudflare-migration-test`; do not merge to `main` or deploy Production without separate authorization.
- Do not send SMS, make real payments, change database retention, create snapshots or perform restore operations without the necessary explicit authorization and confirmation of any cost.

## Universal Auto-Repair
A repository-specific Universal Auto-Repair workflow is available on `universal-auto-repair`. It retries validation and may use a local Ollama + Aider model on a GitHub-hosted runner for narrowly scoped source fixes. It protects authentication, authorization, payments, sales, cash shifts, database/migrations, secrets, deployment configuration and workflow files. It does not deploy Production. ERP-specific recovery on `cloudflare-migration-test` remains separate.
