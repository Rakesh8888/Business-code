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
try {
  const response = await fetch(new URL("/api/health", parsed), {
    method: "GET",
    redirect: "manual",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.status !== "ok" || body.database !== "connected") {
    console.error("Test Worker health check failed:", response.status, body.status || "unknown", body.database || "unknown");
    process.exit(1);
  }
  console.log("PASS Test Worker health and PostgreSQL connection.");
} catch (error) {
  console.error("Test Worker health request failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
}
