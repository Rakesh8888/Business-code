import { readFileSync } from "node:fs";

const checks = [
  ["same-origin request guard", "src/lib/http.ts", "request.nextUrl.origin"],
  ["database-backed sessions", "src/lib/session.ts", "INSERT INTO auth_sessions"],
  ["revocable session lookup", "src/lib/session.ts", "s.revoked_at IS NULL"],
  ["four-hour idle timeout", "src/lib/session.ts", "interval '4 hours'"],
  ["concurrent session cap", "src/lib/session.ts", "maxActiveSessionsPerUser = 10"],
  ["TOTP AES-GCM encryption", "src/lib/mfa.ts", "aes-256-gcm"],
  ["TOTP time drift validation", "src/lib/mfa.ts", "30_000"],
  ["keyed recovery-code hashes", "src/lib/mfa.ts", 'createHmac("sha256"'],
  ["single-use MFA challenge", "src/lib/mfa.ts", "mfa_challenge_used:"],
  ["owner and admin mandatory MFA gate", "src/lib/session.ts", "includes(role) && rows[0].mfa_enabled !== true"],
  ["login response flags admin MFA enrollment", "src/app/api/auth/login/route.ts", '["owner", "admin"].includes(String(user.role))'],
  ["MFA setup blocks ERP routes", "src/lib/http.ts", "MFA_SETUP_REQUIRED"],
  ["manager-only purchase routes", "src/app/api/purchases/route.ts", "includes(session!.role)"],
  ["management-only expenses", "src/app/api/expenses/route.ts", "const managementRoles"],
  ["reports management roles", "src/app/api/reports/summary/route.ts", "includes(session!.role)"],
  ["expense date validation uses digit groups", "src/app/api/expenses/route.ts", "/^\\d{4}-\\d{2}-\\d{2}$/"],
  ["password login origin check", "src/app/api/auth/login/route.ts", "requireSameOrigin(request)"],
  ["MFA login origin check", "src/app/api/auth/mfa/verify/route.ts", "requireSameOrigin(request)"],
  ["MFA enrollment rate limit", "src/app/api/auth/security/mfa/verify/route.ts", "mfa_enroll_verify:"],
  ["recovery rotation rate limit", "src/app/api/auth/security/mfa/recovery/route.ts", "mfa_recovery_rotate:"],
  ["recovery codes require TOTP", "src/app/api/auth/security/mfa/recovery/route.ts", "verifyTotp("],
  ["password change requires current password", "src/app/api/auth/security/password/route.ts", "verifyPassword(currentPassword"],
  ["password change requires step-up MFA", "src/app/api/auth/security/password/route.ts", "A valid authenticator code is required"],
  ["password change revokes other sessions", "src/app/api/auth/security/password/route.ts", "revoke_reason='password_changed'"],
  ["staff access changes revoke sessions", "src/app/api/staff/route.ts", "staff_role_changed"],
  ["security responses are not cached", "src/app/api/auth/security/mfa/recovery/route.ts", "Cache-Control"],
  ["Owner-only staff MFA recovery", "src/app/api/auth/security/mfa/reset-staff/route.ts", "session!.role !== \"owner\""],
  ["staff MFA reset is rate limited", "src/app/api/auth/security/mfa/reset-staff/route.ts", "owner_mfa_staff_reset:"],
  ["MFA enrollment status is not cached", "src/app/api/auth/security/mfa/enroll/route.ts", "Cache-Control"],
  ["session revocation response is not cached", "src/app/api/auth/security/sessions/route.ts", "Cache-Control"],
  ["staff MFA reset requires Owner password verification", "src/app/api/auth/security/mfa/reset-staff/route.ts", "verifyPassword(currentPassword"],
  ["staff MFA reset requires Owner TOTP", "src/app/api/auth/security/mfa/reset-staff/route.ts", "verifyTotp("],
  ["staff MFA reset revokes all target sessions", "src/app/api/auth/security/mfa/reset-staff/route.ts", "owner_mfa_reset"],
  ["staff MFA reset invalidates recovery codes", "src/app/api/auth/security/mfa/reset-staff/route.ts", "DELETE FROM auth_recovery_codes"],
  ["staff MFA reset revokes passkeys", "src/app/api/auth/security/mfa/reset-staff/route.ts", "UPDATE auth_passkeys SET revoked_at=now()"],
  ["password setup invite uses origin validation", "src/app/api/auth/password/setup/invite/route.ts", "requireSameOrigin(request)"],
  ["password setup uses Turnstile", "src/app/api/auth/password/setup/route.ts", "verifyTurnstile("],
  ["owner setup response is not cached", "src/app/api/auth/password/setup/route.ts", "Cache-Control"],
  ["owner invite token response is not cached", "src/app/api/auth/password/setup/invite/route.ts", "Cache-Control"],
  ["MFA reset is restricted to Admin accounts", "src/app/api/auth/security/mfa/reset-staff/route.ts", "String(targets[0].role) !== \"admin\""],
  ["session introspection validates database session", "src/app/api/auth/me/route.ts", "currentSession(true)"],
  ["authentication introspection responses are not cached", "src/app/api/auth/me/route.ts", "Cache-Control"],
  ["logout responses are not cached", "src/app/api/auth/logout/route.ts", "Cache-Control"],
  ["legacy OTP endpoints stay disabled", "src/app/api/auth/otp/request/route.ts", "status: 410"],
  ["WhatsApp webhook validates HMAC signature", "src/app/api/webhooks/whatsapp/route.ts", "x-hub-signature-256"],
  ["staff routes enforce admin roles", "src/app/api/staff/route.ts", "includes(session!.role)"],
  ["customer reads are tenant scoped", "src/app/api/customers/route.ts", "tenant_id="],
  ["payment routes require sessions", "src/app/api/payments/route.ts", "requireSession()"],
  ["health endpoint returns generic database status", "src/app/api/health/route.ts", "database: \"connected\""],
  ["WhatsApp webhook streams bounded request bodies", "src/app/api/webhooks/whatsapp/route.ts", "readLimitedBody(request, maxWebhookBytes)"],
  ["WhatsApp webhook enforces 1 MiB body limit", "src/app/api/webhooks/whatsapp/route.ts", "const maxWebhookBytes = 1_048_576"],
  ["WhatsApp webhook validates JSON content type", "src/app/api/webhooks/whatsapp/route.ts", "application/json"],
  ["WhatsApp webhook caps message processing", "src/app/api/webhooks/whatsapp/route.ts", "totalMessages > 500"],
  ["WhatsApp webhook caps entry count", "src/app/api/webhooks/whatsapp/route.ts", "payload.entry.length > 20"],
  ["WhatsApp webhook caps changes per entry", "src/app/api/webhooks/whatsapp/route.ts", "entry.changes.length > 50"],
  ["WhatsApp webhook rejects invalid UTF-8", "src/app/api/webhooks/whatsapp/route.ts", 'new TextDecoder("utf-8", { fatal: true })'],
  ["sales customer references are tenant scoped", "src/app/api/sales/route.ts", "Customer not found in this business account."],
  ["purchase supplier references are tenant scoped", "src/app/api/purchases/route.ts", "Supplier not found in this business account."],
  ["cashier discounts are restricted", "src/app/api/sales/route.ts", "Only management can apply invoice discounts."],
  ["supplier administration is management-only", "src/app/api/suppliers/route.ts", 'requireSession({roles:["owner","admin","manager"]})'],
  ["product creation is management-only", "src/app/api/products/route.ts", '["owner","admin","manager"].includes(session!.role)'],
  ["staff administration excludes cashier", "src/app/api/staff/route.ts", '["owner", "admin"].includes(session!.role)'],
  ["security event history is tenant-scoped", "src/app/api/auth/security/events/route.ts", "WHERE tenant_id = $1"],
  ["password lockouts create security events", "src/app/api/auth/login/route.ts", "'login.password'"],
  ["MFA failures create security events", "src/app/api/auth/mfa/verify/route.ts", "'login.mfa','failure'"],
  ["repeated password failures create suspicious-login alerts", "src/app/api/auth/login/route.ts", "'login.suspicious'"],
  ["repeated MFA failures create suspicious-login alerts", "src/app/api/auth/mfa/verify/route.ts", "'login.suspicious'"],
  ["passkey authentication has per-user rate limiting", "src/app/api/auth/passkeys/login/verify/route.ts", "passkey_login:"],
  ["passkey authentication failures are audited", "src/app/api/auth/passkeys/login/verify/route.ts", "'passkey.login','failure'"],
  ["passkey signature counters update atomically", "src/lib/passkeys.ts", "AND sign_count=$5"],
];

const failures = [];
for (const [label, path, marker] of checks) {
  let source = "";
  try { source = readFileSync(new URL("../" + path, import.meta.url), "utf8"); }
  catch { failures.push(label + ": file missing"); continue; }
  if (!source.includes(marker)) failures.push(label + ": required control missing");
}
if (failures.length) {
  console.error("Security guard failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("Security guard passed: " + checks.length + " source-level security assertions.");
