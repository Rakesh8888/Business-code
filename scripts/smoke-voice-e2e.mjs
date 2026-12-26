const baseValue = process.env.TEST_BASE_URL;
const cookie = process.env.TEST_OWNER_COOKIE || "";
if (!baseValue || !cookie.startsWith("siva_erp_session=")) { console.error("Set TEST_BASE_URL and TEST_OWNER_COOKIE; cookie values are never printed."); process.exit(2); }
const base = new URL(baseValue);
if (base.protocol !== "https:" || base.hostname !== "siva-billing-erp-test.sivaramtotti.workers.dev") throw new Error("Safety stop: Live Voice E2E is restricted to the dedicated TEST Worker.");
async function post(module) { return fetch(new URL("/api/voice/session", base), { method:"POST", redirect:"manual", headers:{accept:"application/json","content-type":"application/json",cookie,origin:base.origin}, body:JSON.stringify({module,language:"te-IN"}), signal:AbortSignal.timeout(30000) }); }
const unsupported = await post("hotel");
const unsupportedData = await unsupported.json().catch(() => ({}));
if (unsupported.status !== 403 || !String(unsupportedData.error || "").toLowerCase().includes("not enabled")) throw new Error("Hotel Live Voice must be rejected by the tenant module allowlist (expected 403); received HTTP " + unsupported.status + ".");
console.log("PASS Hotel Voice action blocked by server-side module allowlist.");
const billing = await post("billing");
const data = await billing.json().catch(() => ({}));
if (billing.status === 429 && String(data.error || "").toLowerCase().includes("allowance")) {
 console.log("SKIP Gemini Billing session preflight: this test tenant has exhausted its monthly Voice AI allowance. No quota or database usage was reset.");
 if (process.env.GITHUB_STEP_SUMMARY) { const {appendFileSync}=await import("node:fs"); appendFileSync(process.env.GITHUB_STEP_SUMMARY,"\n### Live Voice E2E: PARTIAL / QUOTA-BLOCKED\n- Server-side module allowlist: PASS\n- Gemini session provisioning: SKIPPED — this test tenant has exhausted its monthly Voice AI allowance. No quota or database usage was reset.\n- Real microphone/WebRTC audio and spoken billing actions were not tested.\n"); }
 process.exit(0);
}
if (billing.status === 503 && String(data.error || "").includes("GEMINI_API_KEY")) {
 console.error("BLOCKED: authenticated Billing Voice session cannot be provisioned because the Test Worker has no Gemini API secret.");
 if (process.env.GITHUB_STEP_SUMMARY) { const {appendFileSync}=await import("node:fs"); appendFileSync(process.env.GITHUB_STEP_SUMMARY,"\n### Live Voice E2E: BLOCKED\n- Server-side module allowlist: PASS\n- Gemini session provisioning: BLOCKED — configure GEMINI_API_KEY as a secret on the dedicated Test Worker, then rerun this workflow.\n- WebRTC microphone/audio and spoken billing actions were not tested.\n"); }
 process.exit(1);
}
if (billing.status !== 200 || !data.sessionId || !data.interactionId || !data.authToken || data.model !== "gemini-live-1") throw new Error("Gemini Billing session provisioning failed with HTTP " + billing.status + ": " + String(data.error || "invalid session payload").slice(0,300));
if (data.authToken.length < 20) throw new Error("Gemini ephemeral auth token appears invalid.");
const completion = await fetch(new URL("/api/voice/session/" + encodeURIComponent(data.sessionId) + "/complete", base), {method:"POST",headers:{accept:"application/json","content-type":"application/json",cookie,origin:base.origin},body:JSON.stringify({outcome:"failed"}),signal:AbortSignal.timeout(15000)});
const completionData = await completion.json().catch(() => ({}));
if (!completion.ok || completionData.success !== true || completionData.recorded !== true) throw new Error("Could not safely close the provisioned preflight session (HTTP " + completion.status + ").");
console.log("PASS authenticated Gemini Live Billing session provisioned, ephemeral token returned, and test session safely closed.");
if (process.env.GITHUB_STEP_SUMMARY) { const {appendFileSync}=await import("node:fs"); appendFileSync(process.env.GITHUB_STEP_SUMMARY,"\n### Live Voice E2E: PARTIAL PASS\n- Server-side module allowlist: PASS\n- Gemini interaction and ephemeral token provisioning: PASS\n- Session ledger cleanup: PASS\n- Real microphone/WebRTC audio and spoken ERP actions require a real browser/device session and are not covered by this API preflight.\n"); }
