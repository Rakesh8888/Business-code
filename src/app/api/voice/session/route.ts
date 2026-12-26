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

  let body: { module?: unknown; language?: unknown };
  try { body = await request.json(); } catch { return jsonError("Invalid request body.", 400); }
  const moduleKey = String(body.module || "billing");
  const language = String(body.language || "te-IN").slice(0, 20);
  const tenantRows = await db()`SELECT name FROM tenants WHERE id=${session!.tenantId} LIMIT 1`;
  const businessName = String(tenantRows[0]?.name || "Siva ERP Billing").trim().slice(0, 120) || "Siva ERP Billing";
  if (!MODULES.has(moduleKey)) return jsonError("Unsupported voice module.", 400);

  let reservedSessionId: string | null = null;
  try {
    const accessRows = await db()`SELECT enabled, access_mode, monthly_session_limit, max_session_seconds, allowed_modules, expires_at
      FROM tenant_voice_ai_access WHERE tenant_id=${session!.tenantId} LIMIT 1`;
    let access: any = accessRows[0];
    // Test tenants may use a separate demo allowance. This override is activated only
    // when the Worker explicitly lists the tenant in TEST_AUTH_TENANT_IDS; production
    // Workers must not define that variable. It does not modify the shared database.
    const testTenantIds = (getServerEnv("TEST_AUTH_TENANT_IDS") || "").split(",").map(value => value.trim()).filter(Boolean);
    const isIsolatedTestTenant = testTenantIds.includes(session!.tenantId);
    if (!access && isIsolatedTestTenant) {
      access = { enabled: true, access_mode: "demo", monthly_session_limit: 100, max_session_seconds: 180, allowed_modules: ["billing"] };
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
    if (moduleKey !== "billing") return jsonError("This module is not yet released for Live Voice actions. Billing is the only active Voice AI module in this test release.", 501);

    const apiKey = getServerEnv("GEMINI_API_KEY") || getServerEnv("GOOGLE_API_KEY");
    if (!apiKey) return jsonError("Live Voice AI is not configured on the server. Add GEMINI_API_KEY as a secret.", 503);

    const configuredLimit = Number(access.monthly_session_limit || 0);
    const testLimitValue = Number(getServerEnv("TEST_VOICE_AI_MONTHLY_SESSION_LIMIT") || 100);
    const testLimit = Number.isFinite(testLimitValue) ? Math.max(1, Math.min(1000, Math.floor(testLimitValue))) : 100;
    const limit = isIsolatedTestTenant && String(access.access_mode) === "demo" ? testLimit : configuredLimit;
    if (limit <= 0) return jsonError("This month's Voice AI session allowance has been used.", 429);
    // Reserve a session under a tenant-scoped transaction lock so concurrent starts
    // cannot exceed the monthly quota or create unmetered Gemini interactions.
    const reservation = await db().begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${session!.tenantId}), hashtext('voice-ai-monthly-session-quota'))`;
      const usageRows = await tx`SELECT count(*)::int AS used FROM voice_ai_sessions
        WHERE tenant_id=${session!.tenantId} AND created_at >= date_trunc('month', now())`;
      if (Number(usageRows[0]?.used || 0) >= limit) return { limited: true, id: null as string | null };
      const rows = await tx`INSERT INTO voice_ai_sessions
        (tenant_id, user_id, access_mode, module_key, status)
        VALUES (${session!.tenantId}, ${session!.userId}, ${String(access.access_mode)}, ${moduleKey}, 'issued')
        RETURNING id`;
      const id = String(rows[0].id);
      await writeAudit(tx, {
        tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "voice_ai.session_issued", entityType: "voice_ai_session", entityId: id,
        summary: "Reserved a metered Gemini Live voice session",
        afterData: { module: moduleKey, accessMode: access.access_mode }
      });
      return { limited: false, id };
    });
    if (reservation.limited || !reservation.id) return jsonError("This month's Voice AI session allowance has been used.", 429);
    reservedSessionId = reservation.id;

    const systemInstruction = [
      "You are Siva ERP Live Voice Assistant. Speak naturally and concisely in the user's language.",
      "The business display name is: " + businessName + ". Always use this exact tenant-specific business name in the opening greeting. At the start of every new session, greet first with: Hello! Welcome to " + businessName + ". Then briefly ask how you can help. Do not wait for the user to say Hi before greeting. After greeting, listen and respond to the operator. Never use another tenant business name.",
      "You are a voice interface, not the accounting authority. Never invent product names, stock, prices, tax, totals, customer balances, or payment status.",
      "CRITICAL BUSINESS SAFETY RULE — PRICE DIFFERENCE EXPLANATIONS: In every supported language, NEVER guess, infer, speculate, illustrate, or invent why two products, brands, batches, grades, pack sizes, or listings have different prices. Do not attribute a price difference to quality, brand, origin, supplier, freshness, ingredients, grade, packaging, tax, offers, or any other cause unless the exact explanation is explicitly present in verified tenant data and is relevant to the exact SKUs. Merely seeing different prices in inventory is NOT evidence of the reason.",
      "When a customer asks why prices/rates differ (for example, two 25 kg basmati rice packs have different prices), do not explain the cause. Politely say in the customer's language: Please contact the cashier or shop owner for the correct explanation; they can provide accurate information. If the cashier/owner is available, direct the customer to them. If not, ask the customer to speak with them when available. Do not fill the silence with examples or possible reasons.",
      "This no-speculation rule overrides conversational helpfulness and applies regardless of language, accent, mixed-language speech, or how the question is phrased. You may read out verified catalogue prices and compare the displayed amounts, but must not explain WHY they differ without an exact, verified explanation recorded for those exact items.",
      "Never claim a bill, order, payment, CRM record, stock change, or refund was saved unless the authenticated ERP server confirms it.",
      "Never ask for or accept passwords, OTPs, UPI PINs, card PINs, or full card details.",
      "For billing, prepare the draft and read the item list and total aloud. Do not repeatedly ask the operator to press a confirmation button.",
      "CRITICAL DUPLICATE-ITEM SAFETY: Keep track of every item already added to the current draft. If the same exact catalogue SKU is requested again and the operator has not clearly said they want another/additional quantity, do NOT add it a second time automatically. Ask in the operator's language: This exact item is already in the bill. Do you want to add another one? Wait for a clear yes/no. On a clear yes, call resolve_duplicate_addition with confirm=true; on no, call it with confirm=false. Never treat repeated speech recognition/transcription, repetition, hesitation, silence, or an ambiguous answer as confirmation. Do not interrupt a continuous list for different products; ask only when the same exact SKU is repeated.",
      "A bill may be finalized hands-free only after the logged-in operator clearly states that they personally checked and received the customer payment (for example: payment received, డబ్బులు అందాయి). Then call finalize_received_bill exactly once. Never infer payment receipt from silence, customer agreement, or a payment promise. The ERP records the operator attestation; it does not independently verify UPI/card settlement unless a gateway callback exists.",
      "For UPI, card, bank transfer or split payment, the logged-in operator must personally verify the payment in the provider/bank app or terminal before saying it is received. Never treat a customer verbal claim or screenshot alone as proof. State clearly that this is an operator-attested receipt, not an automatic gateway verification.",
      "Only apply a bill discount after the operator clearly asks for a discount amount; use set_bill_discount and let the ERP server enforce role and policy. Never invent discounts. Do not create arbitrary surcharges: ask the operator to add a real catalogued fee/product instead.",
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
          name: "resolve_duplicate_addition",
          description: "Resolve a pending duplicate-item confirmation. Call only after the operator explicitly answers yes or no to the question about adding the repeated product. Set confirm=true only for a clear yes; false for no. Never infer confirmation from silence or unrelated speech.",
          parameters: { type: "object", properties: { confirm: { type: "boolean", description: "True only when the operator explicitly confirms adding the repeated item; false when declined." } }, required: ["confirm"] }
        }, {
          type: "function",
          name: "set_bill_discount",
          description: "Set an invoice-level discount amount in INR. Never exceed the current bill total. ERP server checks manager/owner permissions and discount policy.",
          parameters: { type: "object", properties: { amount: { type: "number", description: "Discount amount in INR." } }, required: ["amount"] }
        }, {
          type: "function",
          name: "set_payment_plan",
          description: "Set the payment method and received amount for the current draft. For split payments supply each received component. Do not mark paid until the logged-in operator says they personally verified receipt.",
          parameters: { type: "object", properties: { payment_method: { type: "string", enum: ["cash","upi","card","bank","other","split"] }, amount_paid: { type: "number" }, payment_breakdown: { type: "array", items: { type: "object", properties: { method: { type: "string", enum: ["cash","upi","card","bank","other"] }, amount: { type: "number" } }, required: ["method","amount"] } } }, required: ["payment_method","amount_paid"] }
        }, {
          type: "function",
          name: "finalize_received_bill",
          description: "Save the current bill after the logged-in operator explicitly states they personally verified that payment has been received. Call only once per draft, after setting the payment plan. Never infer receipt from the customer speaking.",
          parameters: { type: "object", properties: { payment_received: { type: "boolean" } }, required: ["payment_received"] }
        }, {
          type: "function",
          name: "get_draft_total",
          description: "Get the current server-priced product lines and estimated tax-inclusive draft total.",
          parameters: { type: "object", properties: {} }
        }],
        generation_config: { thinking_level: "low", speech_config: [{ voice: "Fola", language }] },
      }),
      cache: "no-store"
    });
    if (!interactionResponse.ok) {
      const detail = await interactionResponse.text();
      console.error("Gemini Live interaction creation failed", interactionResponse.status, detail.slice(0, 500));
      await db()`UPDATE voice_ai_sessions SET status='failed', ended_at=now() WHERE id=${reservedSessionId} AND tenant_id=${session!.tenantId}`;
      return jsonError("Gemini Live could not start a session. Check the server API key, paid-tier access and model availability.", 502);
    }
    const interaction = await interactionResponse.json() as { id?: string };
    if (!interaction.id) {
      await db()`UPDATE voice_ai_sessions SET status='failed', ended_at=now() WHERE id=${reservedSessionId} AND tenant_id=${session!.tenantId}`;
      return jsonError("Gemini Live did not return a session ID.", 502);
    }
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
      await db()`UPDATE voice_ai_sessions SET status='failed', ended_at=now(), provider_interaction_id=${interactionId} WHERE id=${reservedSessionId} AND tenant_id=${session!.tenantId}`;
      return jsonError("Gemini Live could not issue a secure session token.", 502);
    }
    const token = await tokenResponse.json() as { auth_token?: string; expires_at?: string };
    if (!token.auth_token) {
      await db()`UPDATE voice_ai_sessions SET status='failed', ended_at=now(), provider_interaction_id=${interactionId} WHERE id=${reservedSessionId} AND tenant_id=${session!.tenantId}`;
      return jsonError("Gemini Live returned an invalid session token.", 502);
    }
    await db()`UPDATE voice_ai_sessions SET provider_interaction_id=${interactionId} WHERE id=${reservedSessionId} AND tenant_id=${session!.tenantId}`;

    return NextResponse.json({
      sessionId: reservedSessionId,
      businessName,
      interactionId,
      authToken: token.auth_token,
      expiresAt: token.expires_at || null,
      model: "gemini-live-1",
      maxSessionSeconds: Number(access.max_session_seconds || 300)
    }, { headers: { "Cache-Control": "no-store", "Pragma": "no-cache", "Vary": "Cookie" } });
  } catch (error) {
    if (reservedSessionId) await db()`UPDATE voice_ai_sessions SET status='failed', ended_at=now() WHERE id=${reservedSessionId} AND tenant_id=${session!.tenantId} AND status='issued'`.catch(() => {});
    console.error("Voice AI session provisioning error", error);
    return jsonError("Could not create a Voice AI session. Apply migration 028 and check server configuration.", 500);
  }
}
