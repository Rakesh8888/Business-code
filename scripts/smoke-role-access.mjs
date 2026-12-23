const base = process.env.TEST_BASE_URL;
if (!base) {
  console.error("Set TEST_BASE_URL to the dedicated TEST Worker URL.");
  process.exit(2);
}
const parsed = new URL(base);
if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".workers.dev")) {
  console.error("Safety stop: TEST_BASE_URL must be an HTTPS Cloudflare workers.dev test hostname.");
  process.exit(2);
}
const roles = ["OWNER", "ADMIN", "MANAGER", "CASHIER"];
const cookies = Object.fromEntries(roles.map(role => [role, process.env["TEST_" + role + "_COOKIE"] || ""]));
const missing = roles.filter(role => !cookies[role]);
if (missing.length) {
  console.error("Missing authenticated test session secrets: " + missing.map(role => "TEST_" + role + "_COOKIE").join(", "));
  console.error("Use fresh, MFA-complete sessions from the isolated TEST tenant. Values are never printed.");
  process.exit(2);
}

// Verify every supplied cookie is a live session for the role it claims to represent.
// This prevents an Admin cookie accidentally being reused for the Cashier matrix (or vice versa).
for (const role of roles) {
  try {
    const response = await fetch(new URL("/api/auth/me", parsed), {
      method: "GET",
      redirect: "manual",
      headers: { "accept": "application/json", "cookie": cookies[role] },
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({}));
    const expectedRole = role.toLowerCase();
    if (response.status !== 200 || data.user?.role !== expectedRole || !data.user?.id) {
      console.error("Invalid " + role + " test session: expected a live " + expectedRole +
        " identity from /api/auth/me, received HTTP " + response.status + ".");
      process.exit(1);
    }
    console.log("PASS " + role + " session identity verified.");
  } catch (error) {
    console.error("Unable to verify " + role + " test session: " +
      (error instanceof Error ? error.message : "unknown error"));
    process.exit(1);
  }
}

const checks = [
  { path: "/api/purchases", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/api/expenses", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/api/reports/summary", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/api/suppliers", allowed: ["OWNER", "ADMIN", "MANAGER"] },
  { path: "/api/staff", allowed: ["OWNER", "ADMIN"] },
  { path: "/api/admin/audit?limit=1", allowed: ["OWNER", "ADMIN"] },
  { path: "/api/admin/sessions", allowed: ["OWNER", "ADMIN"] },
  { path: "/api/admin/staff-performance", allowed: ["OWNER", "ADMIN"] },
  { path: "/api/admin/cash-shifts", allowed: ["OWNER", "ADMIN"] },
  { path: "/api/products", allowed: ["OWNER", "ADMIN", "MANAGER", "CASHIER"] },
  { path: "/api/sales", allowed: ["OWNER", "ADMIN", "MANAGER", "CASHIER"] },
  { path: "/api/customers", allowed: ["OWNER", "ADMIN", "MANAGER", "CASHIER"] },
  { path: "/api/payments", allowed: ["OWNER", "ADMIN", "MANAGER", "CASHIER"] },
];
const failures = [];
for (const role of roles) {
  for (const check of checks) {
    const expected = check.allowed.includes(role) ? 200 : 403;
    try {
      const response = await fetch(new URL(check.path, parsed), {
        method: "GET",
        redirect: "manual",
        headers: { "accept": "application/json", "cookie": cookies[role] },
        signal: AbortSignal.timeout(10000),
      });
      if (response.status !== expected) {
        failures.push(role + " " + check.path + ": expected " + expected + ", received " + response.status);
      } else {
        console.log("PASS " + role + " " + check.path + " -> " + expected);
      }
    } catch (error) {
      failures.push(role + " " + check.path + ": request failed (" + (error instanceof Error ? error.message : "unknown error") + ")");
    }
  }
}
if (failures.length) {
  console.error("\nAuthenticated role-access smoke test failed:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("\nAuthenticated role-access smoke test passed: " + (roles.length * checks.length) + " read-only permission checks.");
