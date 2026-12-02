import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";

export const runtime = "nodejs";
const normalizePhone = (value: string) => {
  const digits = value.replace(/[^0-9]/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
};
const stopWords = new Set(["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPT OUT", "OPT-OUT", "ఆపు", "వద్దు", "ఆపండి"]);

const maxWebhookBytes = 1_048_576;

async function readLimitedBody(request: NextRequest, limit: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function validSignature(raw: string, signature: string | null) {
  const secret = getServerEnv("WHATSAPP_APP_SECRET");
  if (!secret || !signature?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = Array.from(digest).map((b) => b.toString(16).padStart(2, "0")).join("");
  const supplied = signature.slice(7);
  if (expected.length !== supplied.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return difference === 0;
}

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === getServerEnv("WHATSAPP_VERIFY_TOKEN") && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Webhook verification failed." }, { status: 403 });
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "Webhook content type must be application/json." }, { status: 415 });
  }
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxWebhookBytes) {
    return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
  }
  let raw = "";
  try {
    const body = await readLimitedBody(request, maxWebhookBytes);
    if (body === null) return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
    raw = body;
  } catch {
    return NextResponse.json({ error: "Webhook payload is not valid UTF-8." }, { status: 400 });
  }
  if (!(await validSignature(raw, request.headers.get("x-hub-signature-256")))) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }
  let payload: any;
  try { payload = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.entry) || payload.entry.length > 20) {
    return NextResponse.json({ error: "Webhook payload structure is invalid or exceeds limits." }, { status: 400 });
  }
  let totalMessages = 0;
  for (const entry of payload.entry) {
    if (!entry || !Array.isArray(entry.changes) || entry.changes.length > 50) {
      return NextResponse.json({ error: "Webhook changes are invalid or exceed limits." }, { status: 400 });
    }
    for (const change of entry.changes) {
      const messages = change?.value?.messages;
      if (messages !== undefined && !Array.isArray(messages)) {
        return NextResponse.json({ error: "Webhook messages must be an array." }, { status: 400 });
      }
      totalMessages += Array.isArray(messages) ? messages.length : 0;
      if (totalMessages > 500) {
        return NextResponse.json({ error: "Webhook message count exceeds the limit." }, { status: 413 });
      }
    }
  }

  const expectedPhoneId = getServerEnv("WHATSAPP_PHONE_NUMBER_ID");
  const defaultTenantId = getServerEnv("DEFAULT_TENANT_ID");
  const sql = db();
  let processed = 0;
  let ignored = 0;

  for (const entry of payload.entry) {
    for (const change of entry.changes) {
      const value = change.value || {};
      const phoneNumberId = String(value.metadata?.phone_number_id || "");
      if (!phoneNumberId) continue;
      const mapped = await sql.unsafe("SELECT tenant_id FROM whatsapp_business_accounts WHERE phone_number_id=$1 AND active=true LIMIT 1", [phoneNumberId]);
      const tenantId = mapped[0]?.tenant_id || (defaultTenantId && expectedPhoneId === phoneNumberId ? defaultTenantId : null);
      if (!tenantId) continue;
      for (const message of value.messages || []) {
        const phone = normalizePhone(String(message.from || ""));
        const messageId = String(message.id || "");
        if (!phone || !messageId) { ignored++; continue; }
        const body = String(message.text?.body || "").trim();
        const command = body.toUpperCase().replace(/\s+/g, " ");
        const isStop = stopWords.has(command);
        const didProcess = await sql.begin(async (tx) => {
          const inserted = await tx.unsafe(
            "INSERT INTO whatsapp_inbound_messages(tenant_id,provider_message_id,phone_e164,message_type,command) VALUES($1,$2,$3,$4,$5) ON CONFLICT(tenant_id,provider_message_id) DO NOTHING RETURNING id",
            [tenantId, messageId, phone, String(message.type || "unknown"), isStop ? "STOP" : null]
          );
          if (!inserted.length) return false;
          if (isStop) {
            const current = await tx.unsafe(
              "SELECT customer_id FROM customer_messaging_preferences WHERE tenant_id=$1 AND phone_e164=$2",
              [tenantId, phone]
            );
            const customerId = current[0]?.customer_id || null;
            await tx.unsafe(
              "INSERT INTO customer_messaging_preferences(tenant_id,customer_id,phone_e164,whatsapp_marketing_consent,marketing_opted_out_at,consent_source) VALUES($1,$2,$3,false,now(),'whatsapp_stop') ON CONFLICT(tenant_id,phone_e164) DO UPDATE SET whatsapp_marketing_consent=false,marketing_opted_out_at=now(),consent_source='whatsapp_stop',updated_at=now()",
              [tenantId, customerId, phone]
            );
            await tx.unsafe(
              "INSERT INTO marketing_suppression_list(tenant_id,phone_e164,reason,source) VALUES($1,$2,'STOP','whatsapp') ON CONFLICT(tenant_id,phone_e164) DO UPDATE SET reason='STOP',source='whatsapp',created_at=now()",
              [tenantId, phone]
            );
            await tx.unsafe(
              "INSERT INTO customer_consent_events(tenant_id,customer_id,phone_e164,purpose,action,source,provider_message_id) VALUES($1,$2,$3,'whatsapp_marketing','revoked','whatsapp_stop',$4)",
              [tenantId, customerId, phone, messageId]
            );
          }
          return true;
        });
        if (!didProcess) { ignored++; continue; }
        processed++;
      }
    }
  }
  return NextResponse.json({ received: true, processed, ignored });
}
