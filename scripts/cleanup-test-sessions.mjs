// CI cleanup revokes temporary role sessions even when an earlier authenticated test fails.
const baseValue = process.env.TEST_BASE_URL;
if (!baseValue) {
  console.error("TEST_BASE_URL is required for isolated test-session cleanup.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  console.error("Safety stop: cleanup is restricted to the dedicated Siva ERP TEST Worker.");
  process.exit(2);
}
const failures = [];
for (const role of ["OWNER", "ADMIN", "MANAGER", "CASHIER"]) {
  const cookie = process.env["TEST_" + role + "_COOKIE"] || "";
  if (!cookie) continue;
  try {
    const response = await fetch(new URL("/api/auth/logout", base), {
      method: "POST",
      redirect: "manual",
      headers: { accept: "application/json", origin: base.origin, cookie },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 200) failures.push(role + " logout returned HTTP " + response.status);
    else console.log("PASS " + role + " TEST session cleanup.");
  } catch {
    failures.push(role + " logout request failed.");
  }
}
if (failures.length) {
  console.error("TEST session cleanup failed: " + failures.join("; "));
  process.exit(1);
}

const tenantBCookie = process.env.TEST_TENANT_B_OWNER_COOKIE || "";
if (tenantBCookie) {
  try {
    const response = await fetch(new URL("/api/auth/logout", base), {
      method: "POST",
      redirect: "manual",
      headers: { accept: "application/json", origin: base.origin, cookie: tenantBCookie },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 200) failures.push("Tenant B Owner logout returned HTTP " + response.status);
    else console.log("PASS Tenant B Owner TEST session cleanup.");
  } catch {
    failures.push("Tenant B Owner logout request failed.");
  }
}
