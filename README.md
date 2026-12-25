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

## Product separation
- This repository contains the Siva Billing ERP only. CRM, Restaurant POS, Fashion POS (including hardware workflows), and Pharmacy POS are separate products with separate application code and release cycles. Shared platform foundations may be maintained in the master-code architecture without bundling each product into this ERP.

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
- Latest authenticated Test Worker validation passed on 2026-12-25: GitHub Actions run [51752471710](https://github.com/Rakesh8888/Business-code/actions/runs/51752471710), workflow head commit `f7e8209aae2412b396b585eb3e7bace21a33cdf1`.
- Passed: production dependency audit, schema/security/API-route guards, core billing regression assertions, TypeScript, standard Next.js build, Cloudflare build, Test Worker deployment, PostgreSQL health, and real-browser smoke.
- Unauthenticated API protection passed for 28 protected GET routes.
- Four isolated TEST identities (Owner, Admin, Manager, Cashier) were bootstrapped and verified. The authenticated role matrix passed 52 permission checks.
- Authenticated cashier billing E2E passed: cashier identity and logout audit, shift opening, sale creation, payment ledger and partial-payment collection, Owner cancellation, over-refund rejection, partial refund ledger record, stock restoration, Trace360 public bill verification when enabled, cashier activity reporting, and zero-variance shift closing. Temporary TEST sessions were revoked after the run.
- The browser smoke test passed for the login page, Owner/Admin SMS OTP interface, Cashier email/password interface, legacy login redirect, unauthenticated Admin guard, and absence of uncaught browser errors.
- These results verify the listed flows in the isolated TEST environment only. They do not establish production readiness or prove every ERP module end-to-end.
- Real SMS OTP delivery/provider reliability, external UPI/bank settlement, database backup-and-restore drills, cross-tenant isolation under adversarial tests, and full CRUD workflows for every module remain unverified.
- The current automated role matrix is read-only for its listed routes. A successful GET permission check is not proof that every create/edit/delete workflow works.
- Restaurant POS is excluded from this ERP and will be developed as a separate product. Historical migration 004 is retained for database migration safety; migration 013 removes its tables, and migration 025 removes the leftover feature flag. Trace360 `pos_terminals` is only ERP invoice-terminal provenance, not a restaurant or fashion POS application.
- Production `main`, production database, production Worker, production secrets and DNS have not been deployed by this TEST workflow.
 
## Secrets, privacy and release safety
- Keep this repository private.
- Never commit or paste API keys, database URLs, session secrets, OTP secrets, Turnstile secrets, SMS codes, cookies or customer data.
- Keep credentials in the appropriate Test Worker Secret bindings or GitHub Actions `test` environment secrets.
- Never use real customer or production transaction data in automated tests.
- Keep application changes on `cloudflare-migration-test`; do not merge to `main` or deploy Production without separate authorization.
- Do not send SMS, make real payments, change database retention, create snapshots or perform restore operations without the necessary explicit authorization and confirmation of any cost.

## Universal Auto-Repair
A repository-specific Universal Auto-Repair workflow is available on `universal-auto-repair`. It retries validation and may use a local Ollama + Aider model on a GitHub-hosted runner for narrowly scoped source fixes. It protects authentication, authorization, payments, sales, cash shifts, database/migrations, secrets, deployment configuration and workflow files. It does not deploy Production. ERP-specific recovery on `cloudflare-migration-test` remains separate.
