# Siva Billing ERP — Security Operations

## Authentication policy

- Owner/Admin: registered mobile number in E.164 format + six-digit SMS OTP through TextBee, with Cloudflare Turnstile.
- Cashier/Staff: email + password, with Cloudflare Turnstile.
- OTP expires after five minutes and allows at most three incorrect attempts.
- OTP values are generated cryptographically, HMAC-hashed before storage, consumed once, and rate-limited by phone and source IP.
- Passwords are stored as salted PBKDF2-SHA256 hashes; never as plaintext.
- Do not enable TOTP, passkey or authenticator setup as a prerequisite for the intended ERP login flow.

## Test Worker configuration

Configure only the dedicated Test Worker:
- `DEFAULT_TENANT_ID`: synthetic test tenant UUID.
- `SESSION_SECRET`: independent random secret, at least 32 characters.
- `SECURITY_ENCRYPTION_KEY`: independent random key used for OTP HMAC protection.
- `TEXTBEE_API_KEY`: secret for the SMS provider.
- `TURNSTILE_SECRET_KEY`: matching test-hostname Turnstile secret.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public site key (not secret).
- `HYPERDRIVE`: binding to the isolated Test Neon branch only.

Optional TextBee variables: `TEXTBEE_DEVICE_ID` and `TEXTBEE_BASE_URL`. The source sends SMS through TextBee's gateway. A successful provider HTTP response means accepted by the gateway, not confirmed delivery to a handset.

Never read, print, log, paste or commit secret values to verify their presence. Verify only the binding name and type. Do not use Production secrets in Test.

## Session controls

- Signed HttpOnly session cookie; SameSite=Lax.
- Session records are stored in the database and can be revoked.
- Absolute session expiry: 12 hours.
- Idle session expiry: 4 hours.
- Maximum 10 active sessions per user; older sessions are revoked when the cap is exceeded.
- Successful sign-in and explicit logout write audit events.
- Owner/Admin active-session view is read-only and does not remotely terminate another user's session.

## Role and tenant boundaries

- Owner/Admin can access permitted administrative APIs, feature settings and tenant activity history.
- Manager and Cashier access is restricted by server-side API role checks.
- Staff administration is Owner/Admin only; only Owner may assign the Admin role.
- Owner account cannot be deactivated or demoted through staff administration.
- Every business query and mutation must be scoped to the signed-in tenant.
- UI hiding is not authorization. Every sensitive API must enforce its own role and tenant checks.
- Public Trace360 verification must not expose customer personal information.

## Business-operation controls

- Product, purchase, sale, payment and stock mutations must be transactionally consistent.
- Sale creation validates stock and recalculates totals server-side.
- Cash receipts require an open cashier shift.
- Bill cancellation requires a reason, records actor/time, and restores stock.
- Refunds are restricted to authorized roles and cannot exceed the amount actually collected.
- UPI/card/bank payment or refund ledger entries are not proof of external settlement.
- Audit history is read-only and must not be mutable by normal application users.
- Feature settings cannot bypass subscription entitlements or turn off core authentication, billing, security or audit protections.

## Test and release security gates

1. Confirm Test Worker binding names/types without revealing secrets.
2. Confirm Hyperdrive points only to the isolated Test Neon branch.
3. Validate schema and migration state before applying any migration.
4. Verify `/api/health` and database readiness.
5. Test Owner/Admin SMS OTP only after explicit authorization for a real SMS.
6. Test Cashier/Staff password login, lockout, session expiry and logout.
7. Test Owner/Admin, Manager and Cashier authorization for reads and writes.
8. Test cross-tenant isolation for every tenant-owned resource.
9. Test sale, payment, due, cancellation, refund, stock restoration and cashier reconciliation.
10. Test branch transfer, Trace360, feature entitlement and audit history.
11. Complete a backup and restore drill before production release.

A source assertion, successful build, HTTP health check or read-only role matrix is not a full end-to-end security test. A skipped test is not a pass.

## Operational restrictions

- Use synthetic data in automated tests; never use real customer or production transaction data.
- Do not send real SMS, perform real payments, change database retention, create snapshots or perform restore operations without the necessary explicit authorization and cost review.
- Never merge the Test Branch or deploy Production without separate explicit authorization.
