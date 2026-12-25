# Siva Billing ERP — Isolated Test Environment

Use only these existing Test resources. Do not create another database or use Production.

## Test resources

- Repository: `Rakesh8888/Business-code`
- Development branch: `cloudflare-migration-test`
- Neon project: `flat-wave-81453268`
- Neon branch: `siva-erp-test` (`br-still-flower-be1rf189`)
- Database: `neondb`
- Test tenant: `642fd4d0-9d6d-4345-9818-f9922213df50`
- Cloudflare Worker: `siva-billing-erp-test`
- Test URL: https://siva-billing-erp-test.sivaramtotti.workers.dev

Production `main`, Production Neon data, Production Worker, Production secrets and DNS are out of scope.

## Authentication and secrets

- Owner/Admin: registered E.164 mobile + SMS OTP through TextBee.
- Cashier/Staff: email + password.
- Turnstile protects OTP requests and staff password login.
- OTP expires after five minutes and permits at most three incorrect attempts.
- Never paste cookies, passwords, OTPs, API keys, session tokens, database URLs or secret values into chat, source files or logs.
- Verify Worker binding names/types only; never print Secret values.

Required Test Worker configuration:
- `HYPERDRIVE`: isolated Test Neon branch only.
- `DEFAULT_TENANT_ID`: the synthetic test tenant UUID.
- `SESSION_SECRET`, `SECURITY_ENCRYPTION_KEY`, `TEXTBEE_API_KEY`, `TURNSTILE_SECRET_KEY`: Worker Secrets.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public build-time Turnstile key.
- Optional `TEXTBEE_DEVICE_ID`, `TEXTBEE_BASE_URL`.

## Database boundary and Restaurant POS removal

- Historical migration 004 remains in the repository for migration-history safety.
- Migration 013 removes Restaurant POS tables.
- Migration 025 removes the Restaurant feature key from the feature-key constraint and deletes any remaining Restaurant feature/audit rows.
- Migration 025 was applied to this isolated Test branch on 2026-12-25 after confirming there were zero Restaurant feature and audit rows. The constraint was re-read and verified to exclude `restaurant`.
- A read-only schema check found no Restaurant-named tables in the public schema.
- Trace360 `pos_terminals` is invoice-terminal provenance only; it is not Restaurant, Fashion or Pharmacy POS software.

## Latest validation notes

Use the current [GitHub Actions history](https://github.com/Rakesh8888/Business-code/actions) for live status. A historical passing run does not prove the current commit is passing.

Previously verified full pipeline run [51752471710](https://github.com/Rakesh8888/Business-code/actions/runs/51752471710) passed dependency audit, schema/security/API-route/billing checks, TypeScript, Next.js and Cloudflare builds, Test Worker deployment, PostgreSQL health, authenticated role checks, cashier billing E2E and browser smoke.

The latest full Test Worker run [51774400327](https://github.com/Rakesh8888/Business-code/actions/runs/51774400327) completed successfully on 2026-12-25. It passed health, unauthenticated route protection, all 52 authenticated role checks, Customer/Supplier/Product/Purchase/Expense/Staff module E2E, purchase-driven branch stock increment, staff deactivation persistence, Cashier Billing E2E, session cleanup and browser smoke. The E2E run also verified shift open/close, sale, payment, cancellation, refund validation, stock restoration, logout audit and zero-variance shift close.

## Authenticated CI tests

The workflow creates short-lived Owner, Admin, Manager and Cashier sessions through a secret-protected endpoint restricted to the exact Test Worker hostname. It verifies role identity, masks cookies in logs and revokes temporary sessions during cleanup.

The authenticated module E2E covers customer, supplier, product, purchase, expense, staff and summary-report workflows. Cashier billing E2E covers shift open/close, sale, payment, cancellation, refund validation, stock restoration, logout audit and reports. A skipped test is not a pass.

Dedicated synthetic account emails use the `.invalid` domain and must never be copied to Production. Do not expose cookie values or add them to source control.

## External actions and backup/restore limits

These remain unverified:
- Real SMS delivery through TextBee. Do not send a live SMS without explicit authorization and confirmation of possible provider cost.
- External UPI/bank settlement. ERP payment/refund records are not external settlement proof.
- Backup/restore drill. Do not create paid snapshots, extend retention or restore over the active Test branch without explicit approval and cost review. A safe restore drill should use a disposable isolated branch.
- Cross-tenant isolation E2E passed in follow-up Test Worker run [51776230981](https://github.com/Rakesh8888/Business-code/actions/runs/51776230981) after the per-session cache fix. It verified tenant-scoped Customer/Supplier/Product lists, Tenant B retaining access to its own records after Tenant A reads, and rejection of the tested cross-tenant Product update, Purchase and Sale operations. Broader adversarial coverage remains a release-hardening task.
- Full authenticated Trace360 sale-to-QR-print runtime test; public bill verification was exercised only when the feature was enabled for the test tenant.

## Release safety

1. Keep code changes on `cloudflare-migration-test`.
2. Run the full Test Worker validation/deployment workflow after application changes.
3. Do not merge the draft PR into `main` or deploy Production.
4. Do not send real SMS, make real payments, change retention, create snapshots or overwrite/restore databases without the necessary explicit authorization.
5. Do not represent a skipped or failed test as passed.
