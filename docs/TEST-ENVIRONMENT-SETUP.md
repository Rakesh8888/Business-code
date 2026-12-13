# SIVA ERP — Isolated Test Environment

This guide uses the existing test resources only. Do not create another database or use production resources.

## Existing test resources
- Private GitHub repository: `Rakesh8888/Business-code`
- Test branch: `cloudflare-migration-test`
- Neon project: `flat-wave-81453268`
- Neon test branch: `siva-erp-test` (`br-still-flower-be1rf189`)
- Database: `neondb`
- Cloudflare test Worker: `siva-billing-erp-test`

Production `main`, production Neon data and production Worker are out of scope.

## Worker bindings and configuration
Required:
- `HYPERDRIVE`: Hyperdrive binding to the isolated test Neon branch only.
- `DEFAULT_TENANT_ID`: test tenant UUID.
- `SESSION_SECRET`: Cloudflare Worker Secret, at least 32 random characters.
- `SECURITY_ENCRYPTION_KEY`: separate Cloudflare Worker Secret, at least 32 random characters.
- `TEXTBEE_API_KEY`: Cloudflare Worker Secret, not a plain-text variable.
- `TURNSTILE_SECRET_KEY`: Cloudflare Worker Secret.

TextBee optional configuration:
- `TEXTBEE_DEVICE_ID`: Worker variable if the TextBee device ID is required.
- `TEXTBEE_BASE_URL`: optional Worker variable; source default is `https://api.textbee.dev/api/v1`.

Public configuration:
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public Turnstile site key for the test hostname.

Never share or commit secret values. Verify only whether expected binding names exist and whether sensitive bindings are Secret type. Do not display Secret values.

## Current authentication behavior
- Owner/Admin login: registered E.164 mobile number and SMS OTP via TextBee.
- Cashier/Staff login: email and password.
- Turnstile is required for OTP requests and Staff password login.
- OTP expires after five minutes; three incorrect attempts are allowed.
- Do not use TOTP/Google Authenticator or a hard-coded OTP.

## Database and release verification
The previous setup notes recorded migrations 001–005 as applied, but that is not sufficient to assume later migrations are present. Verify the complete migration state on the test database before testing dependent features, including audit, optional-module and sales-lifecycle migrations 001–012.

Required gates:
1. Confirm current Test branch commit and GitHub Actions status.
2. Verify test Worker bindings by name/type only.
3. Verify Hyperdrive is connected only to the test Neon branch.
4. Verify all required migrations are applied to the test database.
5. Check `/api/health` for database connectivity.
6. Test Owner/Admin SMS OTP only after the account owner explicitly authorizes a real SMS send.
7. Test Staff email/password login, logout and session expiry.
8. Test role permissions and tenant isolation.
9. Test product, purchase, billing, stock, partial-payment, due-ledger, expense and report workflows.
10. Test Admin Dashboard, feature controls and activity history.
11. Apply migration 012 to the TEST database, then test bill cancellation, stock restoration, Owner/Admin refund recording, cashier shift opening/closing and variance calculation.
12. Verify backup and restore.

## Known limitations to track
- Admin Dashboard is a read-only overview using existing report, staff, feature and audit APIs.
- Bill cancellation/refund and cashier cash closing are implemented in the Test branch but require migration 012 and runtime tests. Active session monitoring is read-only and approximate; it is not remote session termination.
- Restaurant POS currently has a database foundation; do not treat the full restaurant workflow as complete.
- A successful GitHub Actions run is not proof of live SMS delivery, database connectivity, deployed Worker behavior, or end-to-end acceptance.

Do not merge the draft pull request, update `main`, change production secrets, run database migrations, or deploy the Worker without separate explicit authorization.
