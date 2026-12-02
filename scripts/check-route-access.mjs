import { readFileSync } from "node:fs";

const policies = [
  ["customer API", "src/app/api/customers/route.ts", ["requireSession()", "tenant_id="]],
  ["expense API", "src/app/api/expenses/route.ts", ["requireSession()", "managementRoles"]],
  ["payment API", "src/app/api/payments/route.ts", ["requireSession()", "session!.tenantId"]],
  ["product collection API", "src/app/api/products/route.ts", ["requireSession()", "owner","admin","manager"]],
  ["product item API", "src/app/api/products/[id]/route.ts", ["requireSession()", "owner","admin","manager", "session!.tenantId"]],
  ["purchase API", "src/app/api/purchases/route.ts", ["requireSession()", "owner","admin","manager", "session!.tenantId"]],
  ["reports API", "src/app/api/reports/summary/route.ts", ["requireSession()", "owner","admin","manager", "session!.tenantId"]],
  ["sales API", "src/app/api/sales/route.ts", ["requireSession()", "session!.tenantId", "Only management can apply invoice discounts."]],
  ["staff API", "src/app/api/staff/route.ts", ["requireSession()", "owner", "admin", "staff_role_changed"]],
  ["supplier API", "src/app/api/suppliers/route.ts", ["requireSession", "owner","admin","manager", "tenant_id="]],
  ["security event API", "src/app/api/auth/security/events/route.ts", ["requireSession", "allowMfaSetup: true", "WHERE tenant_id = $1"]],
  ["session API", "src/app/api/auth/security/sessions/route.ts", ["requireSession", "session!.userId", "requireSameOrigin"]],
  ["login API", "src/app/api/auth/login/route.ts", ["requireSameOrigin(request)", "password_locked_until"]],
  ["MFA login API", "src/app/api/auth/mfa/verify/route.ts", ["requireSameOrigin(request)", "consumeMfaChallenge"]],
  ["logout API", "src/app/api/auth/logout/route.ts", ["requireSameOrigin(request)", "destroySession"]],
  ["session introspection API", "src/app/api/auth/me/route.ts", ["currentSession(true)", "Cache-Control"]],
  ["password setup API", "src/app/api/auth/password/setup/route.ts", ["requireSameOrigin(request)", "verifyTurnstile("]],
  ["password invite API", "src/app/api/auth/password/setup/invite/route.ts", ["requireSameOrigin(request)", "Cache-Control"]],
  ["MFA enrollment API", "src/app/api/auth/security/mfa/enroll/route.ts", ["requireSession", "Cache-Control"]],
  ["MFA verification API", "src/app/api/auth/security/mfa/verify/route.ts", ["requireSession", "requireSameOrigin(request)"]],
  ["MFA recovery API", "src/app/api/auth/security/mfa/recovery/route.ts", ["requireSession", "verifyTotp(", "Cache-Control"]],
  ["password change API", "src/app/api/auth/security/password/route.ts", ["requireSession", "verifyPassword(", "requireSameOrigin(request)"]],
  ["staff MFA reset API", "src/app/api/auth/security/mfa/reset-staff/route.ts", ["requireSession", "session!.role !== \"owner\"", "verifyTotp("]],
  ["passkey registration options", "src/app/api/auth/passkeys/register/options/route.ts", ["requireSession", "requireSameOrigin(request)", "createRegistrationOptions"]],
  ["passkey registration verification", "src/app/api/auth/passkeys/register/verify/route.ts", ["requireSession", "requireSameOrigin(request)", "verifyPasskeyRegistration"]],
  ["passkey login options", "src/app/api/auth/passkeys/login/options/route.ts", ["requireSameOrigin(request)", "verifyTurnstile", "createAuthenticationOptions"]],
  ["passkey login verification", "src/app/api/auth/passkeys/login/verify/route.ts", ["requireSameOrigin(request)", "verifyPasskeyAuthentication", "createSession", "setMfaChallenge", "isBlocked(userId)"]],
  ["passkey management API", "src/app/api/auth/security/passkeys/route.ts", ["requireSession", "requireSameOrigin(request)", "revoked_at=now()"]],
  ["admin feature controls API", "src/app/api/admin/features/route.ts", ['requireSession({ roles: ["owner", "admin"] })', "requireSameOrigin(request)", "tenant_feature_audit"]],
  ["authenticated feature flags API", "src/app/api/features/route.ts", ["requireSession()", "tenant_id = ${session!.tenantId}", "Cache-Control"]],
];

const publicPolicies = [
  ["health endpoint is intentionally public and generic", "src/app/api/health/route.ts", ["status: \"ok\"", "database: \"connected\""]],
  ["Turnstile site-key endpoint exposes only the public site key", "src/app/api/config/turnstile/route.ts", ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "Cache-Control"]],
  ["WhatsApp webhook authenticates provider signatures", "src/app/api/webhooks/whatsapp/route.ts", ["x-hub-signature-256", "maxWebhookBytes"]],
  ["legacy OTP request endpoint is disabled", "src/app/api/auth/otp/request/route.ts", ["status: 410"]],
  ["legacy OTP verify endpoint is disabled", "src/app/api/auth/otp/verify/route.ts", ["status: 410"]],
];

const failures = [];
const checked = [...policies, ...publicPolicies];
for (const [label, path, markers] of checked) {
  let source = "";
  try { source = readFileSync(new URL("../" + path, import.meta.url), "utf8"); }
  catch { failures.push(label + ": route file missing"); continue; }
  for (const marker of markers) {
    if (!source.includes(marker)) failures.push(label + ": missing expected control marker " + marker);
  }
}
if (failures.length) {
  console.error("Route access guard failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("Route access guard passed: " + checked.length + " API route policies have expected authentication, authorization or explicit-public controls.");
