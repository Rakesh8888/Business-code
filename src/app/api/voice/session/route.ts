import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { getServerEnv } from "@/lib/server-env";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const MODULES = new Set(["billing", "restaurant", "hotel", "retail", "crm", "erp"]);

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;

  const apiKey = getServerEnv("GEMINI_API_KEY") || getServerEnv("GOOGLE_API_KEY");
  if (!apiKey) return jsonError("Live Voice AI is not configured on the server. Add GEMINI_API_KEY as a secret.", 503);

  let body: { module?: unknown; language?: unknown };
  try { body = await request.json(); } catch { return jsonError("Invalid request body.", 400); }
  const moduleKey = String(body.module || "billing");
  const language = String(body.language || "te-IN").slice(0, 20);
  if (!MODULES.has(moduleKey)) return jsonError("Unsupported voice module.", 400);

  try {
    const accessRows = await db()`SELECT enabled, access_mode, monthly_session_limit, max_session_seconds, allowed_modules, expires_at
      FROM tenant_voice_ai_access WHERE tenant_id=${session!.tenantId} LIMIT 1`;
    let access: any = accessRows[0];
    // Isolated Test Worker tenants receive a tightly capped demo only when no explicit grant exists.
    // This environment variable is not configured on production Workers.
    if (!access) {
      const testTenantIds = (getServerEnv("TEST_AUTH_TENANT_IDS") || "").split(",").map(value => value.trim()).filter(Boolean);
      if (testTenantIds.includes(session!.tenantId)) {
        access = { enabled: true, access_mode: "demo", monthly_session_limit: 10, max_session_seconds: 180, allowed_modules: ["billing"] };
      }
    }
    if (!access || access.enabled !== true || !["demo", "paid"].includes(String(access.access_mode))) {
      return jsonError("Voice AI is not enabled for this business. Ask the Owner/Admin to enable a Demo or Paid plan.", 403);
    }
    if (String(access.access_mode) === "paid") {
      const subscriptions = await db()`SELECT status, expires_at, feature_entitlements FROM tenant_subscriptions WHERE tenant_id=${session!.tenantId} LIMIT 1`;
      const subscription = subscriptions[0];
      const entitlements = subscription?.feature_entitlements && typeof subscription.feature_entitlements === "object" ? subscription.feature_entitlements as Record<string, unknown> : {};
      if (!subscription || subscription.status !== "active" || (subscription.expires_at && new Date(String(subscription.expires_at)).getTime() <= Date.now()) || entitlements.voice_ai !== true) {
        return jsonError("Voice AI requires an active paid subscription with the Voice AI entitlement.", 403);
      }
    }
    if (access.expires_at && new Date(String(access.expires_at)).getTime() <= Date.now()) {
      return jsonError("Voice AI access has expired.", 403);
    }
    const allowedModules = Array.isArray(access.allowed_modules) ? access.allowed_modules.map(String) : [];
    if (!allowedModules.includes(moduleKey)) return jsonError("Voice AI is not enabled for this module.", 403);

    const usageRows = await db()`SELECT count(*)::int AS used FROM voice_ai_sessions
      WHERE tenant_id=${session!.tenantId} AND created_at >= date_trunc('month', now())`;
    const used = Number(usageRows[0]?.used || 0);
    const limit = Number(access.monthly_session_limit || 0);
    if (limit <= 0 || used >= limit) return jsonError("This month's Voice AI session allowance has been used.", 429);

    const systemInstruction = [
      "You are Siva ERP Live Voice Assistant. Speak naturally and concisely in the user's language.",
      "You are a voice interface, not the accounting authority. Never invent product names, stock, prices, tax, totals, customer balances, or payment status.",
      "Never claim a bill, order, payment, CRM record, stock change, or refund was saved unless the authenticated ERP server confirms it.",
      "Never ask for or accept passwords, OTPs, UPI PINs, card PINs, or full card details.",
      "For billing, prepare the draft and read the item list and total aloud. Do not repeatedly ask the operator to press a confirmation button.",
      "A bill may be finalized hands-free only after the authenticated operator clearly says that cash has physically been received (for example: cash received, డబ్బులు అందాయి). Then call finalize_cash_bill exactly once. Never infer cash receipt from silence, customer agreement, or a payment promise.",
      "Do not mark UPI, card, or bank transfers as paid based only on speech, a customer showing a screen, or a verbal claim. Those methods require a verified payment-provider success callback. Until integrated, leave them pending and explain that automatic verification is not yet available.",
      "Never auto-apply discounts, refunds, voids, or stock adjustments. Read the proposed change and ask for a clear spoken instruction; enforce role permissions in the ERP server.",
      "If a requested action is not available through a verified ERP tool, explain that it is not yet enabled and do not pretend to perform it.",
      "Current module: " + moduleKey + "."
    ].join(" ");

    const interactionResponse = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model: "gemini-live-1",
        store: false,
        system_instruction: systemInstruction,
        tools: [{
          type: "function",
          name: "search_inventory",
          description: "Search this authenticated business branch's live inventory by product name, brand, category or SKU. Use this before answering stock or brand questions.",
          parameters: { type: "object", properties: { query: { type: "string", description: "Product, brand, category or SKU search phrase." } }, required: ["query"] }
        }, {
          type: "function",
          name: "add_item_to_draft",
          description: "Add a product to the current unsaved bill draft. Only use a product returned by search_inventory. Ask for clarification if multiple matches are possible.",
          parameters: { type: "object", properties: { product_query: { type: "string", description: "Exact product or brand name from inventory." }, quantity: { type: "number", description: "Requested quantity in the product's stock unit." } }, required: ["product_query", "quantity"] }
        }, {
          type: "function",
          name: "change_draft_quantity",
          description: "Change the quantity of an existing draft bill item. This does not save a bill.",
          parameters: { type: "object", properties: { product_query: { type: "string", description: "Product name in the current draft." }, quantity: { type: "number", description: "New total quantity; use zero to remove." } }, required: ["product_query", "quantity"] }
        }, {
          type: "function",
          name: "remove_draft_item",
          description: "Remove an item from the current unsaved bill draft. Never save the bill.",
          parameters: { type: "object", properties: { product_query: { type: "string", description: "Product name in the current draft." } }, required: ["product_query"] }
        }, {
          type: "function",
          name: "finalize_cash_bill",
          description: "Save the current draft as a cash-paid sale only after the authenticated operator explicitly states that the physical cash has been received. Never use for UPI, card or bank payments. Call at most once per draft.",
          parameters: { type: "object", properties: { cash_received: { type: "boolean", description: "Must be true only when the operator clearly said the cash was received." } }, required: ["cash_received"] }
        }, {
          type: "function",
          name: "get_draft_total",
          description: "Get the current server-priced product lines and estimated tax-inclusive draft total.",
          parameters: { type: "object", properties: {} }
        }],
        generation_config: { thinking_level: "low", speech_config: [{ voice: "Fola", language }] },
        api_version: "v1beta"
      }),
      cache: "no-store"
    });
    if (!interactionResponse.ok) {
      const detail = await interactionResponse.text();
      console.error("Gemini Live interaction creation failed", interactionResponse.status, detail.slice(0, 500));
      return jsonError("Gemini Live could not start a session. Check the server API key, paid-tier access and model availability.", 502);
    }
    const interaction = await interactionResponse.json() as { id?: string };
    if (!interaction.id) return jsonError("Gemini Live did not return a session ID.", 502);
    const interactionId = String(interaction.id);

    const tokenResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions/${encodeURIComponent(interactionId)}/auth_tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({}),
      cache: "no-store"
    });
    if (!tokenResponse.ok) {
      const detail = await tokenResponse.text();
      console.error("Gemini Live ephemeral token creation failed", tokenResponse.status, detail.slice(0, 500));
      return jsonError("Gemini Live could not issue a secure session token.", 502);
    }
    const token = await tokenResponse.json() as { auth_token?: string; expires_at?: string };
    if (!token.auth_token) return jsonError("Gemini Live returned an invalid session token.", 502);

    const inserted = await db().begin(async tx => {
      const rows = await tx`INSERT INTO voice_ai_sessions
        (tenant_id, user_id, provider_interaction_id, access_mode, module_key, status)
        VALUES (${session!.tenantId}, ${session!.userId}, ${interactionId}, ${String(access.access_mode)}, ${moduleKey}, 'issued')
        RETURNING id`;
      await writeAudit(tx, {
        tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "voice_ai.session_issued", entityType: "voice_ai_session", entityId: String(rows[0].id),
        summary: "Issued a short-lived Gemini Live voice session",
        afterData: { module: moduleKey, accessMode: access.access_mode }
      });
      return rows[0];
    });

    return NextResponse.json({
      sessionId: String(inserted.id),
      interactionId,
      authToken: token.auth_token,
      expiresAt: token.expires_at || null,
      model: "gemini-live-1",
      maxSessionSeconds: Number(access.max_session_seconds || 300)
    }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache", "Vary": "Cookie" } });
  } catch (error) {
    console.error("Voice AI session provisioning error", error);
    return jsonError("Could not create a Voice AI session. Apply migration 028 and check server configuration.", 500);
  }
}
