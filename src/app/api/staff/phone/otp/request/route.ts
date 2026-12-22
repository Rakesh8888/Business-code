import { createHash, createHmac, randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { getServerEnv } from "@/lib/server-env";
import { requireFeature, featurePlanEntitled } from "@/lib/features";

export const runtime = "nodejs";
const phonePattern = /^\\+[1-9]\\d{7,14}$/;
const phoneHash = (phone: string) => createHash("sha256").update(phone).digest("hex");
const otpHash = (tenantId: string, userId: string, phone: string, code: string, pepper: string) =>
  createHmac("sha256", pepper).update([tenantId, userId, phone, code].join(":")).digest("hex");

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  const disabled = await requireFeature(session!.tenantId, "staff");
  if (disabled && !(await featurePlanEntitled(session!.tenantId, "trace360"))) return disabled;

  try {
    const body = await request.json();
    const phone = String(body.phone ?? "").trim();
    if (!phonePattern.test(phone)) {
      return NextResponse.json({ error: "Enter a valid mobile number with country code, e.g. +919876543210." }, { status: 400 });
    }

    const pepper = getServerEnv("SECURITY_ENCRYPTION_KEY");
    const apiKey = getServerEnv("TEXTBEE_API_KEY");
    if (!pepper || pepper.length < 32 || !apiKey) {
      return NextResponse.json({ error: "Staff mobile verification is not configured. Contact the administrator." }, { status: 503 });
    }

    const existing = await db().unsafe(
      "SELECT id FROM users WHERE tenant_id=$1 AND phone=$2 AND active=true LIMIT 1",
      [session!.tenantId, phone]
    );
    if (existing.length) return NextResponse.json({ error: "This mobile number is already assigned to an active account." }, { status: 409 });

    const now = new Date();
    const windowStart = new Date(Math.floor(now.getTime() / 900000) * 900000);
    const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const ipScope = "staff_otp_ip:" + phoneHash(ip);
    const ipLimit = await db().unsafe(
      `INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,blocked_until,updated_at)
       VALUES($1,$2,1,NULL,now())
       ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,
       blocked_until=CASE WHEN auth_rate_limits.attempts+1>10 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,
       updated_at=now() RETURNING attempts,blocked_until`,
      [ipScope, windowStart]
    );
    if (Number(ipLimit[0]?.attempts) > 10 || ipLimit[0]?.blocked_until) {
      return NextResponse.json({ error: "Too many verification requests from this network. Try again after 15 minutes." }, { status: 429 });
    }

    const scope = "staff_otp:" + phoneHash(session!.tenantId + ":" + phone);
    const limit = await db().unsafe(
      `INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,blocked_until,updated_at)
       VALUES($1,$2,1,NULL,now())
       ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,
       blocked_until=CASE WHEN auth_rate_limits.attempts+1>3 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,
       updated_at=now() RETURNING attempts,blocked_until`,
      [scope, windowStart]
    );
    if (Number(limit[0]?.attempts) > 3 || limit[0]?.blocked_until) {
      return NextResponse.json({ error: "Too many OTP requests for this mobile number. Try again after 15 minutes." }, { status: 429 });
    }

    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    const hash = otpHash(session!.tenantId, session!.userId, phone, code, pepper);
    await db().unsafe(
      "UPDATE staff_phone_verifications SET consumed_at=now() WHERE tenant_id=$1 AND created_by=$2 AND phone=$3 AND consumed_at IS NULL",
      [session!.tenantId, session!.userId, phone]
    );
    await db().unsafe(
      "INSERT INTO staff_phone_verifications(tenant_id,created_by,phone,otp_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '5 minutes')",
      [session!.tenantId, session!.userId, phone, hash]
    );

    const base = (getServerEnv("TEXTBEE_BASE_URL") || "https://api.textbee.dev/api/v1").replace(/\\/$/, "");
    const payload: Record<string, unknown> = {
      recipients: [phone],
      message: "Your Siva Billing ERP staff mobile verification OTP is " + code + ". It expires in 5 minutes. Do not share it."
    };
    const deviceId = getServerEnv("TEXTBEE_DEVICE_ID");
    if (deviceId) payload.deviceId = deviceId;

    const sent = await fetch(base + "/gateway/send-sms", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "Idempotency-Key": "siva-staff-otp-" + crypto.randomUUID() },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    if (!sent.ok) {
      await db().unsafe(
        "UPDATE staff_phone_verifications SET consumed_at=now() WHERE tenant_id=$1 AND created_by=$2 AND phone=$3 AND otp_hash=$4 AND consumed_at IS NULL",
        [session!.tenantId, session!.userId, phone, hash]
      );
      return NextResponse.json({ error: "OTP could not be sent. Check the SMS gateway configuration." }, { status: 502 });
    }

    return NextResponse.json({ success: true, message: "Verification OTP sent. It expires in 5 minutes." }, {
      headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch {
    return NextResponse.json({ error: "Unable to send verification OTP. Please try again." }, {
      status: 500, headers: { "Cache-Control": "no-store" }
    });
  }
}
