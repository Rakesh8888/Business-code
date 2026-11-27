import { NextRequest, NextResponse } from "next/server";
import { randomInt, createHash } from "node:crypto";
import { db } from "@/lib/db";

export const runtime = "nodejs";
const normalizePhone = (value: unknown) => {
  const raw = String(value ?? "").trim().replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : null;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const phone = normalizePhone(body.phone);
    if (!phone) return NextResponse.json({ error: "Enter mobile number with country code, e.g. +919876543210." }, { status: 400 });

    const tenantId = process.env.DEFAULT_TENANT_ID;
    const otpHashSecret = process.env.OTP_HASH_SECRET;
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const template = process.env.WHATSAPP_OTP_TEMPLATE;
    if (!tenantId) return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });
    if (!otpHashSecret || otpHashSecret.length < 32) {
      return NextResponse.json({ error: "Secure OTP configuration is incomplete. Admin must set OTP_HASH_SECRET to a random value of at least 32 characters." }, { status: 503 });
    }
    if (!token || !phoneNumberId || !template) {
      return NextResponse.json({ error: "WhatsApp OTP is not configured yet. Admin must add WhatsApp Business API settings." }, { status: 503 });
    }

    const sql = db();
    const users = await sql`SELECT id FROM users WHERE tenant_id = ${tenantId} AND phone = ${phone} AND active = true LIMIT 1`;
    if (!users.length) return NextResponse.json({ error: "This mobile number is not registered for this ERP. Ask the owner/admin to add it." }, { status: 404 });

    const lock = await sql`SELECT locked_until FROM login_otp_challenges WHERE tenant_id = ${tenantId} AND phone = ${phone} AND locked_until > now() ORDER BY created_at DESC LIMIT 1`;
    if (lock.length) return NextResponse.json({ error: "Too many incorrect OTP attempts. Try again after 15 minutes." }, { status: 429 });
    const recent = await sql`SELECT created_at FROM login_otp_challenges WHERE tenant_id = ${tenantId} AND phone = ${phone} AND created_at > now() - interval '60 seconds' ORDER BY created_at DESC LIMIT 1`;
    if (recent.length) return NextResponse.json({ error: "Please wait 60 seconds before requesting another OTP." }, { status: 429 });
    const count = await sql`SELECT count(*)::int AS total FROM login_otp_challenges WHERE tenant_id = ${tenantId} AND phone = ${phone} AND created_at > now() - interval '1 hour'`;
    if (Number(count[0]?.total ?? 0) >= 5) return NextResponse.json({ error: "OTP request limit reached. Try again later." }, { status: 429 });

    const otp = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const otpHash = createHash("sha256").update(tenantId + ":" + phone + ":" + otp + ":" + otpHashSecret).digest("hex");
    await sql`INSERT INTO login_otp_challenges(tenant_id, phone, otp_hash, expires_at) VALUES(${tenantId}, ${phone}, ${otpHash}, now() + interval '5 minutes')`;

    const graphVersion = process.env.WHATSAPP_GRAPH_VERSION || "v27.0";
    const response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone.replace("+", ""),
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_OTP_LANGUAGE || "en_US" },
          components: [
            { type: "body", parameters: [{ type: "text", text: otp }] },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: otp }] }
          ]
        }
      })
    });
    if (!response.ok) {
      await sql`UPDATE login_otp_challenges SET consumed_at = now() WHERE tenant_id = ${tenantId} AND phone = ${phone} AND consumed_at IS NULL`;
      return NextResponse.json({ error: "WhatsApp could not send the OTP. Check the approved template and WhatsApp Business API settings." }, { status: 502 });
    }
    return NextResponse.json({ success: true, message: "OTP sent to your WhatsApp number. It expires in 5 minutes." });
  } catch {
    return NextResponse.json({ error: "Unable to send OTP. Check server and WhatsApp configuration." }, { status: 500 });
  }
}
