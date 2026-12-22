# SIVA ERP — Isolated Test Environment

This guide describes the existing Test Branch resources and the verified status as of 2026-12-22. Use only these resources. Do not create another database or use Production.

## Existing test resources
- Private GitHub repository: `Rakesh8888/Business-code`
- Test branch: `cloudflare-migration-test`
- Neon project: `flat-wave-81453268`
- Neon test branch: `siva-erp-test` (`br-still-flower-be1rf189`)
- Database: `neondb`
- Test tenant: isolated test tenant
- Cloudflare Test Worker: `siva-billing-erp-test`
- Test app: https://siva-billing-erp-test.sivaramtotti.workers.dev

Production `main`, production Neon data, production Worker, production secrets and DNS are out of scope.

## Authentication and secrets
- Owner/Admin login: registered E.164 mobile number + SMS OTP via TextBee.
- Cashier/Staff login: email + password.
- Turnstile protects OTP requests and Staff password login.
- OTP expires after five minutes; no hard-coded OTP or authenticator-app enrollment is used.
- Never paste cookies, passwords, OTPs, API keys, session tokens or secret values into chat, source files or logs.
- Worker bindings must be checked by name/type only; never print Secret values.

Required Test Worker bindings:
- `HYPERDRIVE`: connected only to the isolated test Neon branch.
- `DEFAULT_TENANT_ID`: test tenant UUID.
- `SESSION_SECRET`: Worker Secret, at least 32 random characters.
- `SECURITY_ENCRYPTION_KEY`: separate Worker Secret, at least 32 random characters.
- `TEXTBEE_API_KEY`: Worker Secret, not a plain-text variable.
- `TURNSTILE_SECRET_KEY`: Worker Secret.
- `TEXTBEE_DEVICE_ID`: optional variable when required by the TextBee device.
- `TEXTBEE_BASE_URL`: optional; source default is `https://api.textbee.dev/api/v1`.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public Turnstile site key for the Test hostname.

## Verified code/build/deployment status
Latest full Test Worker pipeline: GitHub Actions run [51055675007](https://github.com/Rakesh8888/Business-code/actions/runs/51055675007), commit `a4aabbec7e1113825a1edeafe76cff113372f1c4` (success). Application source remains unchanged since `f9d68c806fd2a704083cbc3343766cd14ff536be`; the later pipeline commit contained documentation changes only. The updated authenticated E2E script's JavaScript syntax was separately verified by [test-harness run 51056188667](https://github.com/Rakesh8888/Business-code/actions/runs/51056188667).

Passed:
1. Production dependency audit.
2. Source schema, security, API route-access and billing regression checks (108 billing assertions).
3. TypeScript and Next.js production build.
4. OpenNext/Cloudflare build and Test Worker deployment.
5. PostgreSQL health and unauthenticated protected-API checks.
6. Real-browser smoke: sign-in screen, Owner/Admin SMS OTP UI, Cashier email/password UI, legacy `/login` route, protected Admin page, registered shop-town field, and no uncaught browser JavaScript errors.

Verified on the Test database by read-only schema inspection:
- Staff phone verification table and user phone verification column.
- Sales cancellation fields and cancellation actor/reason.
- Refund ledger and cashier shift tables with their constraints/indexes.
- Branch inventory, POS terminal/branch schema and Trace360 bill verification data.
- Incident ticket and append-only audit log tables.

The latest full validation passed before a documentation-only commit. No application source changed after that successful run.

## Authenticated tests still requiring isolated test sessions
The workflow can run:
- Owner/Admin/Manager/Cashier role-access matrix when all four secrets exist.
- Cashier billing lifecycle E2E when the Owner and Cashier secrets exist.

Add secrets only in GitHub Settings → Environments → `test`:
- `TEST_OWNER_COOKIE`
- `TEST_CASHIER_COOKIE`
- Optional for the full role matrix: `TEST_ADMIN_COOKIE`, `TEST_MANAGER_COOKIE`

Use dedicated Test Worker sessions only. Never send cookie values in chat. If only Owner and Cashier sessions are configured, billing E2E can run while the four-role matrix remains skipped.

The authenticated E2E test uses the isolated fixture SKU `TEST-E2E-001`; it must not use real customer or production data. It confirms the supplied session is a Cashier and that a successful login is already present in the audit report, opens and closes its own test shift, creates and cancels a test bill, checks refund validation and stock restoration, records a ledger-only UPI refund, explicitly logs out the test cashier, and verifies that the Admin report's logout count increases. A ledger entry is not external UPI settlement proof.

## External actions and backup/restore limitations
These are intentionally not marked complete:
- **Real SMS delivery:** not tested. Do not send an SMS until the account owner explicitly authorizes a test send and confirms any possible provider cost. ₹0-only operation means leave this untested for now.
- **External UPI settlement:** not tested. Payment method/ledger records do not prove money reached a bank account. Requires an authorized provider/bank test environment.
- **Backup/restore drill:** not verified. Current Neon project reports 6-hour history retention, no manual snapshots and no automatic snapshot schedule. Do not create snapshots, extend retention, or initiate restore without confirming free-tier eligibility and explicit approval; avoid unexpected charges or branch replacement.
- **Authenticated Trace360 sale-to-QR-print runtime:** code/build checks pass, but this needs the authenticated billing E2E session and a real browser print test.

## Product limitations / permission boundaries
- Admin Dashboard summarizes reports, audit history, staff, active sessions, module controls and cash shifts. Active-session view is read-only; it does not remotely terminate sessions.
- Cashier Reports show login/logout counts, bills, sales and cancellation attribution once actual activity exists. The Test database currently has no test sales, payments, refunds or cashier shifts, so these workflows are not runtime-proven.
- Cashiers do not have bill-cancellation permission; Owner/Admin/Manager cancellation is audited.
- Restaurant POS is only a database foundation; do not represent it as a complete operational workflow.
- UPI payment method recorded on a bill is not settlement verification.

## Release safety
1. Keep all changes on `cloudflare-migration-test`.
2. Run the Test Worker validation/build/browser workflow after application changes.
3. Do not merge to `main` or deploy Production.
4. Do not run database migrations, create snapshots, replace branches, send SMS, or make real payments without the required explicit authorization.
5. Do not mark skipped authenticated tests as passed.
