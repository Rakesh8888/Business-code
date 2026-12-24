import { readFileSync } from "node:fs";

const policies = [
  ["GST financial year register is Owner/Admin only and same-origin protected", "src/app/api/retention/financial-years/route.ts", ["requireSession({ roles: managers })", "requireSameOrigin(request)", "session!.tenantId", "annual_return_due_date", "dueDateReference", "retention.financial_year.created"]],
  ["GST financial year report is Owner/Admin only, tenant-scoped and read-only", "src/app/api/retention/financial-years/report/route.ts", ["requireSession({ roles: managers })", "session!.tenantId", "document_date", "spent_on", "annual_return_due_date_plus_72_months", "deletionEnabled: false"]],
  ["Legal retention coverage inventory is Owner/Admin only, tenant-scoped and read-only", "src/app/api/retention/coverage/route.ts", ['requireSession({ roles: managers })', "session!.tenantId", "deletionEnabled: false", "missing_fiscal_year_and_annual_return_due_date", "FROM sales s WHERE s.tenant_id=", "FROM expenses e WHERE e.tenant_id="]],
  ["Legal retention API is Owner/Admin only, tenant-scoped and same-origin protected", "src/app/api/retention/route.ts", ['requireSession({ roles: managers })', "requireSameOrigin(request)", "session!.tenantId", "request.nextUrl.searchParams", "FROM sales WHERE tenant_id=", "FROM expenses WHERE tenant_id=", "retention.legal_hold.created", "retention.storage_cost.recorded", "retention.legal_hold.released", "retention.ca_review.recorded", "retention_ca_reviews", "WHERE r.tenant_id="]],
  ["customer API", "src/app/api/customers/route.ts", ["requireSession()", "tenant_id="]],
  ["expense API", "src/app/api/expenses/route.ts", ["requireSession()", "managementRoles"]],
  ["payment API", "src/app/api/payments/route.ts", ["requireSession()", "session!.tenantId"]],
  ["product collection API", "src/app/api/products/route.ts", ["requireSession()", "owner","admin","manager"]],
  ["product item API", "src/app/api/products/[id]/route.ts", ["requireSession()", "owner","admin","manager", "session!.tenantId"]],
  ["purchase API", "src/app/api/purchases/route.ts", ["requireSession()", "owner","admin","manager", "session!.tenantId", "documentDate", "document_date"]],
  ["reports API", "src/app/api/reports/summary/route.ts", ["requireSession()", "owner","admin","manager", "session!.tenantId"]],
  ["sales API", "src/app/api/sales/route.ts", ["requireSession()", "session!.tenantId", "Only management can apply invoice discounts.", "documentDate", "document_date"]],
  ["staff API", "src/app/api/staff/route.ts", ["requireSession()", "owner", "admin", "staff_role_changed", "STAFF_PHONE_NOT_VERIFIED"]],
  ["staff mobile OTP request API", "src/app/api/staff/phone/otp/request/route.ts", ['requireSameOrigin(request)', 'requireSession({ roles: ["owner", "admin"] })', "TEXTBEE_API_KEY", "staff_otp_ip:"]],
  ["staff mobile OTP verification API", "src/app/api/staff/phone/otp/verify/route.ts", ['requireSameOrigin(request)', 'requireSession({ roles: ["owner", "admin"] })', "timingSafeEqual", "verified_at=now()"]],
  ["supplier API", "src/app/api/suppliers/route.ts", ["requireSession", "owner","admin","manager", "tenant_id="]],
  ["security event API", "src/app/api/auth/security/events/route.ts", ["requireSession", "allowMfaSetup: true", "WHERE tenant_id = $1"]],
  ["session API", "src/app/api/auth/security/sessions/route.ts", ["requireSession", "session!.userId", "requireSameOrigin"]],
  ["login API", "src/app/api/auth/login/route.ts", ["requireSameOrigin(request)", "password_locked_until"]],
  ["SMS OTP request API", "src/app/api/auth/otp/request/route.ts", ["requireSameOrigin(request)", "verifyTurnstile(", "TEXTBEE_API_KEY", "otp_send_ip:"]],
  ["SMS OTP verify API", "src/app/api/auth/otp/verify/route.ts", ["requireSameOrigin(request)", "timingSafeEqual", "createSession("]],
  ["logout API", "src/app/api/auth/logout/route.ts", ["requireSameOrigin(request)", "destroySession"]],
  ["session introspection API", "src/app/api/auth/me/route.ts", ["currentSession(true)", "Cache-Control"]],
  ["password setup API", "src/app/api/auth/password/setup/route.ts", ["requireSameOrigin(request)", "verifyTurnstile("]],
  ["password invite API", "src/app/api/auth/password/setup/invite/route.ts", ["requireSameOrigin(request)", "Cache-Control"]],
  ["password change API", "src/app/api/auth/security/password/route.ts", ["requireSession", "verifyPassword(", "requireSameOrigin(request)"]],
  ["admin feature controls API", "src/app/api/admin/features/route.ts", ['requireSession({ roles: ["owner", "admin"] })', "requireSameOrigin(request)", "tenant_feature_audit"]],
  ["sale cancellation API", "src/app/api/sales/[saleId]/cancel/route.ts", ['requireSession({ roles: ["owner", "admin", "manager"] })', "requireSameOrigin(request)", "stock = stock +"]],
  ["sale refund API", "src/app/api/sales/[saleId]/refund/route.ts", ['requireSession({ roles: ["owner", "admin"] })', "requireSameOrigin(request)", "sale_refunds"]],
  ["cashier shifts API", "src/app/api/cash-shifts/route.ts", ["requireSession()", "requireSameOrigin(request)", "cashier_shifts"]],
  ["cashier shift close API", "src/app/api/cash-shifts/close/route.ts", ["requireSession()", "requireSameOrigin(request)", "expected_cash"]],
  ["admin active sessions API", "src/app/api/admin/sessions/route.ts", ['requireSession({ roles: ["owner", "admin"] })', "s.tenant_id = $1", "Cache-Control"]],
  ["tenant subscription payment submission API", "src/app/api/subscription/payments/route.ts", ['requireSession({ roles: ["owner", "admin"] })', "requireSameOrigin(request)", "status", "reference_no"]],
  ["platform admin payment verification API", "src/app/api/platform-admin/subscription-payments/route.ts", ['requireSession({ platformAdmin: true })', "requireSameOrigin(request)", "payment_verified", "tenant_subscriptions"]],
  ["platform admin subscription API", "src/app/api/platform-admin/subscriptions/route.ts", ['requireSession({ platformAdmin: true })', "requireSameOrigin(request)", "tenant_subscription_events", "feature_entitlements"]],
  ["platform admin overview API", "src/app/api/platform-admin/overview/route.ts", ['requireSession({ platformAdmin: true })', "FROM tenants", "bug_reports", "Cache-Control"]],
  ["platform admin release broadcast API", "src/app/api/platform-admin/releases/route.ts", ['requireSession({ platformAdmin: true })', "requireSameOrigin(request)", "INSERT INTO erp_releases"]],
  ["platform admin bug status API", "src/app/api/platform-admin/bug-reports/[id]/route.ts", ['requireSession({ platformAdmin: true })', "requireSameOrigin(request)", "bug_report_events"]],
  ["authenticated feature flags API", "src/app/api/features/route.ts", ["requireSession()", "tenant_id = ${session!.tenantId}", "Cache-Control"]],
  ["Trace360 branch API", "src/app/api/branches/route.ts", ['requireFeature(session!.tenantId, "trace360")', 'roles: ["owner", "admin"]', "requireSameOrigin(request)"]],
  ["Trace360 bill lookup API", "src/app/api/trace360/bills/[lookup]/route.ts", ['requireFeature(session!.tenantId, "trace360")', 'roles: ["owner", "admin", "manager"]', "session!.tenantId"]],
  ["Trace360 ticket API", "src/app/api/trace360/tickets/route.ts", ['requireFeature(session!.tenantId, "trace360")', "requireSameOrigin(request)", "actor[0].branch_id"]],
  ["Trace360 transfer API", "src/app/api/trace360/transfers/route.ts", ['requireFeature(session!.tenantId, "trace360")', "requireSameOrigin(request)", "branch_stock_transfer_items"]],
  ["Trace360 terminal API", "src/app/api/trace360/terminals/route.ts", ['requireFeature(session!.tenantId, "trace360")', "requireSameOrigin(request)", "trace360.terminal.assigned"]],
  ["Trace360 overview API", "src/app/api/trace360/overview/route.ts", ['requireFeature(session!.tenantId, "trace360")', 'roles: ["owner", "admin"]', "session!.tenantId"]],
  ["Trace360 discount policy API", "src/app/api/trace360/policy/route.ts", ['requireFeature(session!.tenantId, "trace360")', 'roles: ["owner", "admin"]', "requireSameOrigin(request)"]],
  ["CI test session bootstrap is exact-host, secret and tenant restricted", "src/app/api/test-auth/bootstrap/route.ts", ["siva-billing-erp-test.sivaramtotti.workers.dev", "timingSafeEqual", "TEST_AUTH_TENANT_ID", "createSession("]],

];

const publicPolicies = [
  ["Trace360 bill verification is public-safe and token-scoped", "src/app/api/trace360/verify/[token]/route.ts", ["erp_bill_verification", "verified: false", "Cache-Control"]],
  ["health endpoint is intentionally public and generic", "src/app/api/health/route.ts", ["status: \"ok\"", "database: \"connected\""]],
  ["Turnstile site-key endpoint exposes only the public site key", "src/app/api/config/turnstile/route.ts", ["NEXT_PUBLIC_TURNSTILE_SITE_KEY", "Cache-Control"]],
  ["WhatsApp webhook authenticates provider signatures", "src/app/api/webhooks/whatsapp/route.ts", ["x-hub-signature-256", "maxWebhookBytes"]],
  ["legacy authenticator login endpoint is disabled", "src/app/api/auth/mfa/verify/route.ts", ["status: 410"]],
  ["authenticator enrollment endpoint is disabled", "src/app/api/auth/security/mfa/enroll/route.ts", ["status: 410"]],
  ["authenticator verification endpoint is disabled", "src/app/api/auth/security/mfa/verify/route.ts", ["status: 410"]],
  ["authenticator recovery endpoint is disabled", "src/app/api/auth/security/mfa/recovery/route.ts", ["status: 410"]],
  ["staff authenticator reset endpoint is disabled", "src/app/api/auth/security/mfa/reset-staff/route.ts", ["status: 410"]],
  ["passkey login options endpoint is disabled", "src/app/api/auth/passkeys/login/options/route.ts", ["status: 410"]],
  ["passkey login verification endpoint is disabled", "src/app/api/auth/passkeys/login/verify/route.ts", ["status: 410"]],
  ["passkey registration options endpoint is disabled", "src/app/api/auth/passkeys/register/options/route.ts", ["status: 410"]],
  ["passkey registration verification endpoint is disabled", "src/app/api/auth/passkeys/register/verify/route.ts", ["status: 410"]],
  ["passkey management endpoint is disabled", "src/app/api/auth/security/passkeys/route.ts", ["status: 410"]],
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
const retentionSource = readFileSync(new URL("../src/app/api/retention/route.ts", import.meta.url), "utf8");
for (const method of ["POST", "PATCH"]) {
  const start = retentionSource.indexOf("export async function " + method + "(request: NextRequest)");
  const end = retentionSource.indexOf("export async function ", start + 1);
  const block = retentionSource.slice(start, end < 0 ? undefined : end);
  if (start < 0 || !block.includes("requireSameOrigin(request)") || !block.includes('requireSession({ roles: managers })')) {
    failures.push("Legal retention " + method + ": same-origin and Owner/Admin session guards must both be present");
  }
}
if (!retentionSource.includes("final-disposal date cannot be in the future") ||
    !retentionSource.includes("now() AT TIME ZONE 'Asia/Kolkata'")) {
  failures.push("Legal retention: final-disposal date must not be later than the current India date");
}
if (failures.length) {
  console.error("Route access guard failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("Route access guard passed: " + checked.length + " API route policies have expected authentication, authorization or explicit-public controls.");
