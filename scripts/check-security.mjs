import { readFileSync } from "node:fs";

const checks = [
  ["same-origin request guard", "src/lib/http.ts", "request.nextUrl.origin"],
  ["database-backed sessions", "src/lib/session.ts", "INSERT INTO auth_sessions"],
  ["revocable session lookup", "src/lib/session.ts", "s.revoked_at IS NULL"],
  ["four-hour idle timeout", "src/lib/session.ts", "interval '4 hours'"],
  ["concurrent session cap", "src/lib/session.ts", "maxActiveSessionsPerUser = 10"],
  ["Owner/Admin password login redirects to SMS OTP", "src/app/api/auth/login/route.ts", "Owner and Admin accounts must sign in with their registered mobile number and SMS OTP."],
  ["staff password login creates session", "src/app/api/auth/login/route.ts", "createSession(outcome.user"],
  ["password login lockout", "src/app/api/auth/login/route.ts", "password_locked_until"],
  ["OTP request validates international phone", "src/app/api/auth/otp/request/route.ts", "Enter mobile number with country code"],
  ["OTP generated with cryptographic random integer", "src/app/api/auth/otp/request/route.ts", "randomInt(0, 1000000)"],
  ["OTP is HMAC hashed", "src/app/api/auth/otp/request/route.ts", 'createHmac("sha256", pepper)'],
  ["OTP expires after five minutes", "src/app/api/auth/otp/request/route.ts", "interval '5 minutes'"],
  ["OTP send limited per phone", "src/app/api/auth/otp/request/route.ts", "otp_send:"],
  ["OTP send limited per IP", "src/app/api/auth/otp/request/route.ts", "otp_send_ip:"],
  ["OTP uses TextBee secret", "src/app/api/auth/otp/request/route.ts", 'getServerEnv("TEXTBEE_API_KEY")'],
  ["OTP provider key never hardcoded", ".env.example", "TEXTBEE_API_KEY="],
  ["OTP verify reads submitted code", "src/app/api/auth/otp/verify/route.ts", "String(body.code ?? \"\").trim()"],
  ["OTP verify compares hashes in constant time", "src/app/api/auth/otp/verify/route.ts", "timingSafeEqual"],
  ["OTP verify enforces three attempts", "src/app/api/auth/otp/verify/route.ts", "Number(row.attempts) >= 3"],
  ["OTP is consumed once", "src/app/api/auth/otp/verify/route.ts", "consumed_at=now()"],
  ["OTP verification creates session", "src/app/api/auth/otp/verify/route.ts", "createSession("],
  ["mobile update requires current password", "src/app/api/auth/security/phone/route.ts", "verifyPassword(currentPassword"],
  ["mobile audit stores last four digits only", "src/app/api/auth/security/phone/route.ts", "phoneLast4: phone.slice(-4)"],
  ["password change verifies current password", "src/app/api/auth/security/password/route.ts", "verifyPassword(currentPassword"],
  ["password change revokes other sessions", "src/app/api/auth/security/password/route.ts", "revoke_reason='password_changed'"],
  ["staff email/password accounts allow optional phone", "src/app/api/staff/route.ts", "if (phone && !phonePattern.test(phone))"],
  ["Admin account creation requires verified staff mobile", "src/app/api/staff/route.ts", "STAFF_PHONE_NOT_VERIFIED"],
  ["Admin role promotion requires verified mobile", "src/app/api/staff/route.ts", "phone_unverified"],
  ["staff mobile OTP request is session and same-origin protected", "src/app/api/staff/phone/otp/request/route.ts", "requireSession({ roles: [\"owner\", \"admin\"] })"],
  ["staff mobile OTP request is rate limited and sent through TextBee", "src/app/api/staff/phone/otp/request/route.ts", "staff_otp_ip:"],
  ["staff mobile OTP uses HMAC and expires", "src/app/api/staff/phone/otp/request/route.ts", "interval '5 minutes'"],
  ["staff mobile OTP verification uses constant-time comparison", "src/app/api/staff/phone/otp/verify/route.ts", "timingSafeEqual"],
  ["staff mobile OTP verification is bound to requesting admin", "src/app/api/staff/phone/otp/verify/route.ts", "created_by=${session!.userId}"],
  ["admin staff account requires mobile for OTP", "src/app/api/staff/route.ts", "An Admin account requires a registered mobile number for SMS OTP login."],
  ["bug report submission requires same-origin", "src/app/api/bug-reports/route.ts", "requireSameOrigin(request)"],
  ["bug report list is tenant scoped", "src/app/api/bug-reports/route.ts", "WHERE b.tenant_id="],
  ["bug report visibility is reporter or tenant admin only", "src/app/api/bug-reports/route.ts", "b.reporter_user_id="],
  ["bug report status changes require Owner/Admin", "src/app/api/bug-reports/[id]/route.ts", 'roles: ["owner", "admin"]'],
  ["bug report status update is tenant scoped", "src/app/api/bug-reports/[id]/route.ts", "WHERE id="],
  ["release publishing requires Owner/Admin", "src/app/api/releases/route.ts", 'roles: ["owner", "admin"]'],
  ["release notices are tenant scoped", "src/app/api/releases/route.ts", "WHERE tenant_id="],
  ["Online Orders sales are protected by the tenant feature flag", "src/app/api/sales/route.ts", 'requireFeature(session!.tenantId,"online_orders")'],
  ["Online Orders sales validate marketplace values", "src/app/api/sales/route.ts", "swiggy_instamart"],
  ["session introspection validates database session", "src/app/api/auth/me/route.ts", "currentSession(true)"],
  ["CI session bootstrap is restricted to the exact TEST Worker", "src/app/api/test-auth/bootstrap/route.ts", "siva-billing-erp-test.sivaramtotti.workers.dev"],
  ["CI session bootstrap uses constant-time secret comparison", "src/app/api/test-auth/bootstrap/route.ts", "timingSafeEqual"],
  ["CI session bootstrap requires an explicitly isolated TEST tenant", "src/app/api/test-auth/bootstrap/route.ts", "TEST_AUTH_TENANT_ID"],
  ["CI session bootstrap uses the normal database-backed session creator", "src/app/api/test-auth/bootstrap/route.ts", "createSession("],
  ["CI session bootstrap restricts requested tenant to the explicit TEST allowlist", "src/app/api/test-auth/bootstrap/route.ts", "allowedTestTenantIds.includes(requestedTenantId)"],
  ["Worker config declares only the synthetic TEST tenant allowlist", "wrangler.jsonc", "TEST_AUTH_TENANT_IDS"],
  ["security events are tenant scoped", "src/app/api/auth/security/events/route.ts", "WHERE tenant_id = $1"],
  ["security responses are not cached", "src/app/api/auth/security/sessions/route.ts", "Cache-Control"],
  ["WhatsApp webhook validates HMAC signature", "src/app/api/webhooks/whatsapp/route.ts", "x-hub-signature-256"],
  ["legacy TOTP login endpoint is disabled", "src/app/api/auth/mfa/verify/route.ts", "status: 410"],
  ["TOTP enrollment endpoint is disabled", "src/app/api/auth/security/mfa/enroll/route.ts", "status: 410"],
  ["TOTP verification endpoint is disabled", "src/app/api/auth/security/mfa/verify/route.ts", "status: 410"],
  ["TOTP recovery endpoint is disabled", "src/app/api/auth/security/mfa/recovery/route.ts", "status: 410"],
  ["passkey login endpoint is disabled", "src/app/api/auth/passkeys/login/verify/route.ts", "status: 410"],
  ["passkey registration endpoint is disabled", "src/app/api/auth/passkeys/register/verify/route.ts", "status: 410"],
  ["passkey management endpoint is disabled", "src/app/api/auth/security/passkeys/route.ts", "status: 410"],
  ["customer list response is never cached", "src/app/api/customers/route.ts", '"Cache-Control":"no-store"'],
  ["supplier list response is never cached", "src/app/api/suppliers/route.ts", '"Cache-Control":"no-store"'],
  ["product list response is never cached", "src/app/api/products/route.ts", '"Cache-Control": "no-store"'],
  ["purchase list response is never cached", "src/app/api/purchases/route.ts", '"Cache-Control":"no-store"'],
  ["expense list response is never cached", "src/app/api/expenses/route.ts", '"Cache-Control": "no-store"'],
  ["sales list response is never cached", "src/app/api/sales/route.ts", '"Cache-Control":"no-store"'],
  ["payment ledger response is never cached", "src/app/api/payments/route.ts", '"Cache-Control": "no-store"'],
  ["staff list response is never cached", "src/app/api/staff/route.ts", '"Cache-Control": "no-store"'],
  ["business report response is never cached", "src/app/api/reports/summary/route.ts", '"Cache-Control":"no-store"'],
  ["customer list varies by session cookie", "src/app/api/customers/route.ts", '"Vary":"Cookie"'],
  ["supplier list varies by session cookie", "src/app/api/suppliers/route.ts", '"Vary":"Cookie"'],
  ["product list varies by session cookie", "src/app/api/products/route.ts", '"Vary": "Cookie"'],
  ["purchase list varies by session cookie", "src/app/api/purchases/route.ts", '"Vary":"Cookie"'],
  ["expense list varies by session cookie", "src/app/api/expenses/route.ts", '"Vary": "Cookie"'],
  ["sales list varies by session cookie", "src/app/api/sales/route.ts", '"Vary":"Cookie"'],
  ["payment ledger varies by session cookie", "src/app/api/payments/route.ts", '"Vary": "Cookie"'],
  ["staff list varies by session cookie", "src/app/api/staff/route.ts", '"Vary": "Cookie"'],
  ["business report varies by session cookie", "src/app/api/reports/summary/route.ts", '"Vary":"Cookie"'],
];

const negativeChecks = [
  ["session helper has no mandatory authenticator gate", "src/lib/session.ts", "mfaSetupRequired"],
  ["HTTP guard has no MFA setup block", "src/lib/http.ts", "MFA_SETUP_REQUIRED"],
  ["password login does not create authenticator challenges", "src/app/api/auth/login/route.ts", "setMfaChallenge"],
  ["login screen has no passkey sign-in control", "src/app/page.tsx", "signInWithPasskey"],
  ["Security Center has no authenticator setup UI", "src/app/security/page.tsx", "authenticator"],
  ["Security Center has no passkey management UI", "src/app/security/page.tsx", "passkey"],
];

const failures = [];
for (const [label, path, marker] of checks) {
  let source = "";
  try { source = readFileSync(new URL("../" + path, import.meta.url), "utf8"); }
  catch { failures.push(label + ": file missing"); continue; }
  if (!source.includes(marker)) failures.push(label + ": required control missing");
}
for (const [label, path, marker] of negativeChecks) {
  let source = "";
  try { source = readFileSync(new URL("../" + path, import.meta.url), "utf8"); }
  catch { failures.push(label + ": file missing"); continue; }
  if (source.toLowerCase().includes(marker.toLowerCase())) failures.push(label + ": obsolete control still present");
}
if (failures.length) {
  console.error("Security guard failed:\\n" + failures.join("\\n"));
  process.exit(1);
}
console.log("Security guard passed: " + (checks.length + negativeChecks.length) + " SMS OTP, password, session and legacy-auth assertions.");
