# Siva Billing ERP Security Operations

## Environment secrets
Configure secrets only in the TEST Cloudflare Worker secret store. Never commit values or paste them into chat.

- `SESSION_SECRET`: cryptographically random value, at least 32 characters.
- `SECURITY_ENCRYPTION_KEY`: independent cryptographically random value, at least 32 characters. Keep a protected offline backup; losing it makes encrypted TOTP seeds unreadable.
- `OWNER_EMAIL`: exact initial Owner email.
- `OWNER_SETUP_TOKEN`: independent random setup key, at least 32 characters.
- `DEFAULT_TENANT_ID`: test tenant UUID.
- `PASSKEY_RP_ID`: exact relying-party domain (use the exact test Worker hostname `siva-billing-erp-test.sivaramtotti.workers.dev` (not the parent `workers.dev` domain)).
- `PASSKEY_ORIGIN`: exact HTTPS origin of the test Worker, with no trailing slash (use the exact test Worker origin `https://siva-billing-erp-test.sivaramtotti.workers.dev`).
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
- Owner and Admin MFA are mandatory before ERP API access.
- TOTP secrets are encrypted with AES-256-GCM; recovery codes are stored as keyed hashes and consumed once.
- Login and MFA failures are rate-limited/locked; Turnstile is required at login and owner setup.
- Same-origin checks protect login, logout, MFA verification, owner setup, and mutating ERP APIs.
- Staff creation, role changes, access deactivation, MFA and session activity are audited.
- Password/MFA failures and lockouts appear in the Security Center event history. This is an in-app audit trail, not an external push alert.
- Staff deactivation or role changes revoke that staff member's sessions.
- Sensitive authentication and recovery responses use no-store caching headers.
- Browser security headers include HSTS, frame denial, MIME sniffing protection and cross-origin isolation.
- API access policy markers are checked by `npm run check:routes` during CI.
- WebAuthn registration/authentication use single-use, five-minute database challenges; verification enforces the configured origin, RP ID, and user verification. Passkey login verification is rate-limited per account and failures are written to the security event log.
- Passkey credentials store public keys only; private keys and biometrics remain with the authenticator. Users can register and revoke their own passkeys in Security Center. Registration requires the current account password again.
- `npm run smoke:security` performs read-only unauthenticated GET checks against an explicitly supplied test Worker URL.

## Role access matrix

| API area | Owner | Admin | Manager | Cashier |
|---|---|---|---|---|
| Sales and customer lookup/create | Yes | Yes | Yes | Yes |
| Collect payments | Yes | Yes | Yes | Yes |
| Apply invoice discounts | Yes | Yes | Yes | No |
| View/manage products | Yes | Yes | Yes | View |
| Delete products | Yes | Yes | No | No |
| Purchases and suppliers | Yes | Yes | Yes | No |
| Expenses and reports | Yes | Yes | Yes | No |
| Staff administration | Yes | Yes, restricted | No | No |
| Security events | Tenant-wide | Tenant-wide | Own events | Own events |
| Session management | Own sessions | Own sessions | Own sessions | Own sessions |

Staff administration restrictions: Admin cannot create another Admin or change an Admin account; only Owner can assign the Admin role. Owner accounts are protected from staff role/deactivation changes.

All business reads and writes must be tenant-scoped. This matrix reflects current source controls; CI's route guard checks for expected source markers, not every runtime permission outcome.

## Password and recovery maintenance
- Signed-in users can change their password after verifying the current password; MFA-enabled accounts must also provide a current TOTP code.
- Password changes revoke all other active sessions and create a security audit event.
- MFA-enabled users can rotate recovery codes only after a valid current TOTP code; all prior codes are invalidated and other sessions are revoked.
- Recovery-code rotation attempts are rate-limited. Store newly displayed codes offline; they are not retrievable later.

## Recovery and incident response
- If a staff account is compromised, deactivate it from the staff administration flow; its sessions are revoked.
- If a device is lost, use Security Center to revoke that session or all other sessions.
- If Owner access is lost, do not use an email-only or public recovery bypass. Use the controlled Owner recovery procedure below.
- Keep encrypted database backups and test restores on a separate test branch.
- Rotate secrets only with a planned migration and recovery window. Do not delete the old encryption key until encrypted data has been re-encrypted and verified.

### Owner account recovery — controlled offline procedure
This is a documented, controlled DBA procedure, not an in-app self-service feature.
1. Require two-person approval from the business owner/authorized directors and verify identity using records independent of the locked-out email account or phone.
2. Record the incident ID, reason, approvers, date/time, and the identity evidence checked. Do not accept a support chat, email request, or caller ID alone.
3. Take and verify a protected database backup before any change. Restrict the operation to the TEST database until the process has been rehearsed and approved for production.
4. A separately authorized database administrator may perform a one-time, reviewed recovery transaction: invalidate all Owner sessions, delete unused recovery codes, revoke all passkeys, clear the encrypted TOTP seed and enrollment flag, and write a security event identifying the approvers and incident. Never expose database credentials or execute ad-hoc changes from a public endpoint.
5. Restore Owner access only after identity checks; require immediate password review and fresh authenticator enrollment. Verify the new MFA state and audit record before normal ERP use.
6. If the backup, audit record, two-person approval, or identity verification is unavailable, stop. Do not weaken authentication to regain access.

## Webhook abuse controls
- WhatsApp webhook accepts JSON only and verifies the HMAC signature against the exact raw request body before parsing.
- Request bodies are streamed with a 1 MiB maximum; oversized bodies are rejected with HTTP 413.
- Payload structure is validated before processing; each delivery is limited to 20 entries, 50 changes per entry and 500 total messages.
- Provider message IDs are idempotent per tenant, preventing duplicate processing on webhook retries.

## Not yet implemented / not to be represented as available
- Passkey login requires the 008 migration and PASSKEY_RP_ID/PASSKEY_ORIGIN configuration, then real-device verification on the HTTPS test Worker.
- Trusted-device remember-me tokens.
- Full authenticated end-to-end role regression tests. The new smoke test only verifies that unauthenticated GET requests are rejected; it does not test Owner/Admin/Manager/Cashier login flows.
- External email/SMS/push delivery for suspicious sign-ins. Security Center records suspicious/failing sign-in events only.

Static source assertions and route-marker checks are regression tripwires, not proof that all runtime paths or roles have been tested. Do not deploy this branch until remaining items are implemented and tested or explicitly accepted as out of scope.
