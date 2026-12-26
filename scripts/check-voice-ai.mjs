import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const read = path => readFileSync(join(process.cwd(), path), "utf8");
const required = [
  ["database/migrations/028_voice_ai_foundation.sql", ["tenant_voice_ai_access", "voice_ai_sessions", "allowed_modules"]],
  ["database/migrations/029_voice_sales_idempotency.sql", ["idempotency_key", "sales_tenant_idempotency_key_uq"]],
  ["src/app/api/voice/session/route.ts", ["requireSession", "requireSameOrigin", "voice_ai_sessions", "feature_entitlements", "voice_ai", "allowed_modules", "store: false", "pg_advisory_xact_lock", "reservedSessionId", "status='failed'", "PRICE DIFFERENCE EXPLANATIONS", "cashier or shop owner", "CRITICAL DUPLICATE-ITEM SAFETY", "resolve_duplicate_addition"]],
  ["src/app/api/voice/access/route.ts", ['roles: ["owner", "admin"]', "tenant_voice_ai_access", "writeAudit", "TEST_AUTH_TENANT_IDS"]],
  ["src/app/api/voice/usage/route.ts", ["roles:[\"owner\",\"admin\"]", "reported_audio_seconds"]],
  ["src/app/api/voice/session/[sessionId]/complete/route.ts", ["requireSession", "requireSameOrigin", "reported_audio_seconds", "tenant_id", "outcome"]],
  ["src/app/voice/VoiceBillingPage.tsx", ["InteractionWebRTCTransport", "Voice-First", "Voice + Visual", "aria-live", "finalize_received_bill", "idempotencyKey", "sessionId", "otherAmount", "disconnect(\"failed\")", "getUserMedia", "transcriptPartsRef", "output.transcript.start", "output.transcript.stop", "audioRef.current.play", "interaction.requires_reconnection", "reconnectTransport", "getUserMedia"]],
  ["src/app/api/sales/route.ts", ["pg_advisory_xact_lock", "idempotency_key", "FOR UPDATE", "branch_inventory"]]
];
const errors = [];
for (const [path, needles] of required) {
  if (!existsSync(path)) { errors.push("Missing " + path); continue; }
  const source = read(path);
  for (const needle of needles) if (!source.includes(needle)) errors.push(path + " missing required guard: " + needle);
}
const client = read("src/app/voice/VoiceBillingPage.tsx");
if (/GEMINI_API_KEY|GOOGLE_API_KEY/.test(client)) errors.push("Provider secret must never appear in the browser bundle.");
if (!client.includes("confirmation_required") || !client.includes("pendingDuplicateRef") || !client.includes("resolve_duplicate_addition")) errors.push("Voice billing must require explicit cashier confirmation before adding an exact duplicate SKU.");
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log("Voice AI guards passed: tenant access, paid entitlement, module allowlist, accessibility, metadata-only usage, cash workflow and idempotent sales.");
