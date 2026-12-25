import { appendFileSync } from "node:fs";

const baseValue = process.env.TEST_BASE_URL;
const secret = process.env.TEST_AUTH_BOOTSTRAP_SECRET || "";
const githubEnv = process.env.GITHUB_ENV;
if (!baseValue || !secret || secret.length < 32 || !githubEnv) {
  console.error("Configure TEST_BASE_URL, TEST_AUTH_BOOTSTRAP_SECRET (32+ characters), and GITHUB_ENV.");
  process.exit(2);
}
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") {
  console.error("Safety stop: authenticated CI bootstrap is restricted to the dedicated Siva ERP TEST Worker.");
  process.exit(2);
}

for (const role of ["OWNER", "ADMIN", "MANAGER", "CASHIER"]) {
  const email = process.env["TEST_" + role + "_EMAIL"] || "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Missing or invalid GitHub test-environment variable TEST_" + role + "_EMAIL.");
    process.exit(2);
  }
  const response = await fetch(new URL("/api/test-auth/bootstrap", base), {
    method: "POST",
    redirect: "manual",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: "Bearer " + secret,
    },
    body: JSON.stringify({ role: role.toLowerCase(), email }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status !== 200 || data.success !== true || data.role !== role.toLowerCase()) {
    console.error("Could not bootstrap " + role + " TEST session (HTTP " + response.status + "). Check isolated TEST Worker secret, tenant and dedicated account configuration.");
    process.exit(1);
  }

  const setCookie = response.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  if (!cookie.startsWith("siva_erp_session=") || !cookie.includes("=")) {
    console.error("The TEST Worker did not issue the expected session cookie for " + role + ".");
    process.exit(1);
  }
  const identity = await fetch(new URL("/api/auth/me", base), {
    method: "GET",
    redirect: "manual",
    headers: { accept: "application/json", cookie },
    signal: AbortSignal.timeout(10000),
  });
  const identityData = await identity.json().catch(() => ({}));
  if (identity.status !== 200 || identityData.user?.role !== role.toLowerCase() || !identityData.user?.id) {
    console.error("New " + role + " TEST session failed identity verification.");
    process.exit(1);
  }

  // Mask the cookie in Actions logs before making it available to later steps.
  console.log("::add-mask::" + cookie);
  appendFileSync(githubEnv, "TEST_" + role + "_COOKIE=" + cookie + "\n", { mode: 0o600 });
  console.log("PASS " + role + " isolated TEST session created and identity verified.");
}

// A second, synthetic tenant is allowlisted only on the dedicated Test Worker.
// Its Owner session is used exclusively by the cross-tenant isolation smoke test.
const tenantBId = process.env.TEST_TENANT_B_ID || "";
const tenantBOwnerEmail = process.env.TEST_TENANT_B_OWNER_EMAIL || "";
if (!/^[0-9a-f-]{36}$/i.test(tenantBId) || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(tenantBOwnerEmail)) {
  console.error("Missing or invalid TEST_TENANT_B_ID / TEST_TENANT_B_OWNER_EMAIL.");
  process.exit(2);
}
const tenantBResponse = await fetch(new URL("/api/test-auth/bootstrap", base), {
  method: "POST",
  redirect: "manual",
  headers: {
    accept: "application/json",
    "content-type": "application/json",
    authorization: "Bearer " + secret,
  },
  body: JSON.stringify({ role: "owner", email: tenantBOwnerEmail, tenantId: tenantBId }),
  signal: AbortSignal.timeout(15000),
});
const tenantBData = await tenantBResponse.json().catch(() => ({}));
if (tenantBResponse.status !== 200 || tenantBData.success !== true || tenantBData.role !== "owner") {
  console.error("Could not bootstrap synthetic Tenant B Owner session (HTTP " + tenantBResponse.status + ").");
  process.exit(1);
}
const tenantBSetCookie = tenantBResponse.headers.get("set-cookie") || "";
const tenantBCookie = tenantBSetCookie.split(";")[0];
if (!tenantBCookie.startsWith("siva_erp_session=") || !tenantBCookie.includes("=")) {
  console.error("Test Worker did not issue the expected Tenant B Owner session cookie.");
  process.exit(1);
}
const tenantBIdentity = await fetch(new URL("/api/auth/me", base), {
  method: "GET",
  redirect: "manual",
  headers: { accept: "application/json", cookie: tenantBCookie },
  signal: AbortSignal.timeout(10000),
});
const tenantBIdentityData = await tenantBIdentity.json().catch(() => ({}));
if (tenantBIdentity.status !== 200 || tenantBIdentityData.user?.role !== "owner" || tenantBIdentityData.tenantId !== tenantBId) {
  console.error("Synthetic Tenant B session failed tenant/role identity verification.");
  process.exit(1);
}
console.log("::add-mask::" + tenantBCookie);
appendFileSync(githubEnv, "TEST_TENANT_B_OWNER_COOKIE=" + tenantBCookie + "\\n", { mode: 0o600 });
console.log("PASS synthetic Tenant B Owner session created and tenant identity verified.");

