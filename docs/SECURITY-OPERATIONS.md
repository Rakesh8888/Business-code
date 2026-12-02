# Siva Billing ERP Security Operations

## Environment secrets
Configure these only in the TEST Cloudflare Worker secret store. Never commit values or paste them into chat.

- `SESSION_SECRET`: cryptographically random value, at least 32 characters.
- `SECURITY_ENCRYPTION_KEY`: independent cryptographically random value, at least 32 characters. Keep a protected offline backup; losing it makes encrypted TOTP seeds unreadable.
- `OWNER_EMAIL`: exact initial Owner email.
- `OWNER_SETUP_TOKEN`: independent random setup key, at least 32 characters.
- `DEFAULT_TENANT_ID`: test tenant UUID.
- Cloudflare Turnstile site/secret keys: configure for the test hostname.

## Owner first sign-in
1. Generate the one-time invitation from the owner setup screen using the configured setup key and Turnstile.
2. Complete Owner account setup before the 30-minute invitation expires.
3. Sign in and enroll Google Authenticator or Microsoft Authenticator.
4. Save all one-time recovery codes offline; they are displayed only once.
5. Confirm that the Security Center reports MFA enabled before normal ERP use.

## Operational controls implemented
- Database-backed revocable sessions with 12-hour absolute expiry and 4-hour idle timeout.
- Maximum 10 active sessions per account; oldest sessions are revoked when the limit is exceeded.
- Owner and Admin MFA are mandatory before ERP API access; both roles must enroll an authenticator before normal ERP use.
- TOTP secrets are encrypted with AES-256-GCM; recovery codes are stored as keyed hashes and consumed once.
- Login and MFA failures are rate-limited/locked; Turnstile is required at login and owner setup.
- Same-origin checks protect login, logout, MFA verification, owner setup, and mutating ERP APIs.
- Staff creation, role changes, access deactivation, MFA and session activity are audited. Password/MFA failures and lockouts appear in the Security Center event history; this is an in-app audit trail, not an external push alert.
- Staff deactivation or role changes revoke that staff member's sessions.
- Sensitive authentication and recovery responses use no-store caching headers.
- Browser security headers include HSTS, frame denial, MIME sniffing protection and cross-origin isolation.

## Password and recovery maintenance
- Signed-in users can change their password after verifying the current password; MFA-enabled accounts must also provide a current TOTP code.
- Password changes revoke all other active sessions and create a security audit event.
- MFA-enabled users can rotate recovery codes only after a valid current TOTP code; all prior codes are invalidated and other sessions are revoked.
- Recovery-code rotation attempts are rate-limited. Store the newly displayed codes offline; they are not retrievable later.

## Recovery and incident response
- If a staff account is compromised, deactivate it from the staff administration flow; its sessions are revoked.
- If a device is lost, use Security Center to revoke that session or all other sessions.
- If Owner access is lost, do not use an email-only or public recovery bypass. Use the controlled Owner recovery procedure below.
- Keep encrypted database backups and test restores on a separate test branch.
- Rotate secrets only with a planned migration and recovery window. Do not delete the old encryption key until encrypted data has been re-encrypted and verified.

## Role access review
- Owner/Admin: staff administration, reports, expenses, purchases and supplier management.
- Manager: operational sales, products, purchases, expenses, reports and supplier workflows; cannot administer staff.
- Cashier: sales, customer lookup/creation and payment collection; cannot access management-only purchases, expenses, supplier administration or reports.
- All business queries must remain tenant-scoped. Review new API routes against this matrix before adding them.

## Not yet implemented / not to be represented as available
- WebAuthn/FIDO2 passkey registration and sign-in.
- Trusted-device remember-me tokens.
- WebAuthn/FIDO2 passkey registration and sign-in.\n- Trusted-device remember-me tokens.
- Full automated end-to-end authentication and role regression suite.
- External alert delivery for suspicious sign-ins; Security Center currently records suspicious/failing sign-in events only.

The static source assertions are regression tripwires, not end-to-end tests. Do not describe them as proof that every route or role flow has been dynamically tested. Do not deploy this branch until remaining items are either implemented and tested or explicitly accepted as out of scope.

## Webhook abuse controls
- WhatsApp webhook accepts JSON only and verifies the HMAC signature against the exact raw request body before parsing.
- Request bodies are streamed with a 1 MiB maximum; oversized bodies are rejected with HTTP 413.
- Payload structure is validated before processing; each delivery is limited to 20 entries, 50 changes per entry and 500 total messages.
- Provider message IDs are idempotent per tenant, preventing duplicate processing on webhook retries.
- Re-test these limits when changing the WhatsApp provider or webhook schema.

## Staff MFA recovery
- Only the tenant Owner can reset an Admin account's authenticator MFA.
- The Owner must provide the current Owner password and a valid Owner authenticator code; the route does not accept a support override or email-only recovery.
- A reset clears the target user's TOTP secret and recovery codes, revokes all registered passkeys, and signs out every active session for that target.
- The affected staff member must sign in again and complete MFA enrollment before accessing protected ERP functions.
- Owner and non-Admin accounts cannot be reset through this route. If the Owner loses their authenticator and all recovery codes, use the organization's separately controlled identity-verification and database-administrator recovery procedure; never disable MFA through an unauthenticated public endpoint.

\n## Owner account recovery — controlled offline procedure
1. Require two-person approval from the business owner/authorized directors and verify identity using records independent of the locked-out email account or phone.
2. Record the incident ID, reason, approvers, date/time, and the identity evidence checked. Do not accept a support chat, email request, or caller ID alone.
3. Take and verify a protected database backup before any change. Restrict the operation to the TEST database until the process has been rehearsed and approved for production.
4. A separately authorized database administrator may perform a one-time, reviewed recovery transaction: invalidate all Owner sessions, delete unused recovery codes, revoke all passkeys, clear the encrypted TOTP seed and enrollment flag, and write an immutable security event identifying the approvers and incident. Never expose the database credential or execute ad-hoc changes from a public endpoint.
5. Restore Owner access only after the identity checks; require immediate password review and fresh authenticator enrollment. Verify the new MFA state and audit record before normal ERP use.
6. If the database backup, audit record, two-person approval, or identity verification is unavailable, stop. Do not weaken authentication to regain access.
