# Siva Billing ERP — Security Operations

## Authentication policy
- Owner/Admin: registered mobile number in E.164 format plus SMS OTP via TextBee.
- Cashier/Staff: email plus password.
- Do not use Google Authenticator, TOTP enrollment, recovery codes, or passkey flows as a prerequisite for ERP login.
- Owner/Admin password login is rejected; their login flow uses the registered mobile number and SMS OTP.
- Turnstile verification is required when requesting an OTP and for staff email/password login.

## Test Worker configuration
Configure only the isolated TEST Worker. Never paste secret values into chat, GitHub, logs, or support messages.

Required runtime values:
- `DEFAULT_TENANT_ID`: UUID for the isolated test tenant.
- `SESSION_SECRET`: random secret of at least 32 characters.
- `SECURITY_ENCRYPTION_KEY`: independent random secret of at least 32 characters; used as the HMAC key for OTP hashes in the current SMS flow.
- `TEXTBEE_API_KEY`: Cloudflare Worker Secret, never plain text.
- `TURNSTILE_SECRET_KEY`: Cloudflare Worker Secret matching the test hostname's Turnstile widget.

TextBee configuration:
- `TEXTBEE_DEVICE_ID`: Worker variable for the authorized TextBee device ID, if required by the gateway account.
- `TEXTBEE_BASE_URL`: optional Worker variable; defaults in source to `https://api.textbee.dev/api/v1`.
- The source sends SMS to TextBee's `/gateway/send-sms` endpoint. A successful provider HTTP response means accepted by the gateway, not proof of handset delivery.
- Do not send a real test SMS until the account owner explicitly authorizes the test because provider usage may incur cost.

Public build-time configuration:
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public Turnstile site key for the test hostname. This is not a secret.
- `HYPERDRIVE`: binding connected only to the isolated test Neon branch.

Never read, print, log, or copy the value of a Secret to verify its presence. Verify only its binding name and type.

## OTP controls in source
- OTP is six digits and expires after five minutes.
- OTP is stored as an HMAC hash, not as the plaintext code.
- A maximum of three incorrect verification attempts is allowed.
- OTP sending is rate-limited by phone number and source IP.
- A newly requested OTP consumes previous active challenges for the same tenant and phone.
- Verification consumes the challenge under a database row lock.
- Do not bypass these controls or introduce a fixed OTP.

## Session controls in source
- Session cookie is HttpOnly and SameSite=Lax; production cookies are Secure.
- Session token is signed using `SESSION_SECRET`.
- Sessions are stored in the database and can be revoked.
- Absolute session expiry is 12 hours; idle expiry is four hours.
- Maximum ten active sessions per user; excess older sessions are revoked.
- Sign-in and sign-out events are written to the application audit log.

## Role access policy
- Owner/Admin can access Admin APIs, feature controls and tenant activity history.
- Manager and Cashier access is restricted by API-level role checks.
- Staff administration is Owner/Admin only; only Owner may assign the Admin role.
- Owner account cannot be deactivated or demoted through staff administration.
- All business queries must remain tenant-scoped.
- UI hiding is not authorization: every sensitive API must enforce its own role and tenant checks.

## Admin and audit boundaries
- Feature controls can enable/disable optional modules; core billing, products, authentication, security and audit are protected.
- Feature changes are written to tenant-scoped feature audit history.
- Activity history is read-only and depends on the audit migrations being applied.
- Bill cancellation and cashier cash closing are implemented in the Test branch but are not production-ready until migration 012 and runtime tests pass. Active session monitoring is read-only and approximate; it does not remotely terminate sessions.

## Required test gates before release
1. Verify TEST Worker binding names and binding types without reading Secret values.
2. Verify test Hyperdrive points only to the test Neon branch.
3. Verify the test database migrations and schema.
4. Verify `/api/health` returns database connected.
5. Test Owner/Admin SMS OTP request and verification only after explicit authorization for a real SMS.
6. Test Staff email/password login and lockout behavior.
7. Test Owner/Admin, Manager and Cashier API authorization.
8. Test tenant isolation between two test tenants.
9. Test billing, stock, partial payments, dues, expenses and reports.
10. Test Admin Dashboard, feature controls and audit history.
11. Apply migration 012 only to the isolated TEST database; test cancellation stock restoration, Owner/Admin refund recording, cashier shift reconciliation and audit events.
12. Test backup and restore before any production release.

A passing build or source assertion is not an end-to-end security test. Do not merge or deploy to production until the required test gates are complete and the owner explicitly authorizes the release.
