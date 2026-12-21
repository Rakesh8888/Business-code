const base = process.env.TEST_BASE_URL;
if (!base) {
  console.error("Set TEST_BASE_URL to the dedicated TEST Worker URL. This smoke test makes read-only unauthenticated GET requests.");
  process.exit(2);
}
const parsed = new URL(base);
if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".workers.dev")) {
  console.error("Safety stop: TEST_BASE_URL must be an HTTPS Cloudflare workers.dev test hostname.");
  process.exit(2);
}

const protectedRoutes = [
  "/api/customers",
  "/api/expenses",
  "/api/payments",
  "/api/products",
  "/api/purchases",
  "/api/reports/summary",
  "/api/sales",
  "/api/staff",
  "/api/suppliers",
  "/api/auth/security/events",
  "/api/auth/security/sessions",
  "/api/auth/me",
  "/api/admin/audit?limit=1",
  "/api/admin/sessions",
  "/api/admin/staff-performance",
  "/api/admin/cash-shifts",
  "/api/subscription/payments",
  "/api/platform-admin/subscriptions",
  "/api/platform-admin/subscription-payments",
];
const failures = [];
for (const path of protectedRoutes) {
  try {
    const response = await fetch(new URL(path, parsed), {
      method: "GET",
      redirect: "manual",
      headers: { "accept": "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 401) {
      failures.push(path + ": expected 401 without a session, received " + response.status);
    } else {
      console.log("PASS " + path + " -> 401");
    }
  } catch (error) {
    failures.push(path + ": request failed (" + (error instanceof Error ? error.message : "unknown error") + ")");
  }
}
if (failures.length) {
  console.error("\nUnauthenticated access smoke test failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("\nUnauthenticated access smoke test passed for " + protectedRoutes.length + " protected GET routes.");
