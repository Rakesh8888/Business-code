import { createHmac, createHash, randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { requireSameOrigin } from "@/lib/http";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "nodejs";
function phoneHash(phone: string) { return createHash("sha256").update(phone).digest("hex"); }
function otpHash(tenantId: string, phone: string, code: string, pepper: string) {
  return createHmac("sha256", pepper).update(tenantId + ":" + phone + ":" + code).digest("hex");
}
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request); if (originError) return originError;
  try {
    const body = await request.json();
    const phone = String(body.phone ?? "").trim();
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return NextResponse.json({ error: "Enter mobile number with country code, e.g. +919876543210." }, { status: 400 });
    const captcha = await verifyTurnstile(body.captchaToken, request);
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please try again." }, { status: 403 });
    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const pepper = getServerEnv("SECURITY_ENCRYPTION_KEY");
    const apiKey = getServerEnv("TEXTBEE_API_KEY");
    const deviceId = getServerEnv("TEXTBEE_DEVICE_ID");
    if (!tenantId || !pepper || pepper.length < 32 || !apiKey) return NextResponse.json({ error: "SMS OTP is not configured yet. Contact the administrator." }, { status: 503 });
    const windowStart = new Date(Math.floor(Date.now() / 900000) * 900000);
    const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const ipScope = "otp_send_ip:" + phoneHash(ip);
    const ipLimit = await db().unsafe(
      `INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,blocked_until,updated_at)
       VALUES($1,$2,1,NULL,now())
       ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,
       blocked_until=CASE WHEN auth_rate_limits.attempts+1>10 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,
       updated_at=now() RETURNING attempts,blocked_until`, [ipScope, windowStart]);
    if (Number(ipLimit[0]?.attempts) > 10 || ipLimit[0]?.blocked_until) return NextResponse.json({ error: "Too many OTP requests from this network. Try again after 15 minutes." }, { status: 429 });
    const scope = "otp_send:" + phoneHash(phone);
    const limit = await db().unsafe(
      `INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,blocked_until,updated_at)
       VALUES($1,$2,1,NULL,now())
       ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,
       blocked_until=CASE WHEN auth_rate_limits.attempts+1>3 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,
       updated_at=now() RETURNING attempts,blocked_until`, [scope, windowStart]);
    if (Number(limit[0]?.attempts) > 3 || limit[0]?.blocked_until) return NextResponse.json({ error: "Too many OTP requests. Try again after 15 minutes." }, { status: 429 });
    const users = await db().unsafe("SELECT id FROM users WHERE tenant_id=$1 AND phone=$2 AND role IN ('owner','admin') AND active=true AND disabled_at IS NULL LIMIT 1", [tenantId, phone]);
    if (!users.length) return NextResponse.json({ success: true, message: "If this mobile number is registered for an Owner/Admin account, an OTP has been sent." }, { headers: { "Cache-Control": "no-store" } });
    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    const hash = otpHash(tenantId, phone, code, pepper);
    await db().unsafe("UPDATE login_otp_challenges SET consumed_at=now() WHERE tenant_id=$1 AND phone=$2 AND consumed_at IS NULL", [tenantId, phone]);
    await db().unsafe("INSERT INTO login_otp_challenges(tenant_id,phone,otp_hash,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')", [tenantId, phone, hash]);
    const base = (getServerEnv("TEXTBEE_BASE_URL") || "https://api.textbee.dev/api/v1").replace(/\/$/, "");
    const payload: Record<string, unknown> = { recipients: [phone], message: "Your Siva Billing ERP login OTP is " + code + ". It expires in 5 minutes. Do not share it." };
    if (deviceId) payload.deviceId = deviceId;
    const sent = await fetch(base + "/gateway/send-sms", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": apiKey, "Idempotency-Key": "siva-otp-" + crypto.randomUUID() }, body: JSON.stringify(payload), signal: AbortSignal.timeout(10000) });
    if (!sent.ok) {
      await db().unsafe("UPDATE login_otp_challenges SET consumed_at=now() WHERE tenant_id=$1 AND phone=$2 AND otp_hash=$3 AND consumed_at IS NULL", [tenantId, phone, hash]);
      return NextResponse.json({ error: "OTP could not be sent. Check the registered SMS phone and gateway configuration." }, { status: 502 });
    }
    await db().unsafe("INSERT INTO auth_security_events(tenant_id,user_id,event_type,outcome,details) VALUES($1,$2,'login.otp','success',$3::jsonb)", [tenantId, users[0].id, JSON.stringify({ channel: "sms", purpose: "login" })]);
    return NextResponse.json({ success: true, message: "OTP sent. It expires in 5 minutes." }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch { return NextResponse.json({ error: "Unable to send OTP. Please try again." }, { status: 500, headers: { "Cache-Control": "no-store" } }); }
}
