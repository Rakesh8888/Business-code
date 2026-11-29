import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/server-env";
import { randomInt, createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { verifyTurnstile } from "@/lib/turnstile";
import { verifyPassword } from "@/lib/password";

export const runtime = "nodejs";
const normalizePhone = (value: unknown) => {
  const raw = String(value ?? "").trim().replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : null;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const captcha = await verifyTurnstile(body.captchaToken, request);
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured. Admin must add Cloudflare Turnstile keys." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please complete the CAPTCHA again." }, { status: 403 });
    const phone = normalizePhone(body.phone);
    const password = typeof body.password === "string" ? body.password : "";
    if (!phone) return NextResponse.json({ error: "Enter mobile number with country code, e.g. +919876543210." }, { status: 400 });

    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const otpHashSecret = getServerEnv("OTP_HASH_SECRET");
    const token = getServerEnv("WHATSAPP_ACCESS_TOKEN");
    const phoneNumberId = getServerEnv("WHATSAPP_PHONE_NUMBER_ID");
    const template = getServerEnv("WHATSAPP_OTP_TEMPLATE");
    if (!tenantId) return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });
    if (!otpHashSecret || otpHashSecret.length < 32) {
      return NextResponse.json({ error: "Secure OTP configuration is incomplete. Admin must set OTP_HASH_SECRET to a random value of at least 32 characters." }, { status: 503 });
    }
    if (!token || !phoneNumberId || !template) {
      return NextResponse.json({ error: "WhatsApp OTP is not configured yet. Admin must add WhatsApp Business API settings." }, { status: 503 });
    }

    const otp = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const otpHash = createHash("sha256").update(tenantId + ":" + phone + ":" + otp + ":" + otpHashSecret).digest("hex");

    // Serialize OTP requests for this account so concurrent calls cannot bypass the limits.
    const outcome = await db().begin(async (tx: TransactionSql) => {
      const users = await tx`
        SELECT id, password_hash, password_failed_attempts, password_locked_until
        FROM users
        WHERE tenant_id = ${tenantId} AND phone = ${phone} AND active = true
        LIMIT 1 FOR UPDATE
      `;
      if (!users.length) return { kind: "not_registered" as const };
      const user = users[0];
      if (user.password_locked_until && new Date(String(user.password_locked_until)).getTime() > Date.now()) {
        return { kind: "password_locked" as const };
      }
      if (user.password_locked_until) {
        await tx`UPDATE users SET password_failed_attempts = 0, password_locked_until = NULL WHERE id = ${user.id}`;
      }
      if (user.password_hash) {
        if (!password) return { kind: "password_required" as const };
        const validPassword = await verifyPassword(password, String(user.password_hash));
        if (!validPassword) {
          const failed = await tx`
            UPDATE users
            SET password_failed_attempts = LEAST(password_failed_attempts + 1, 5),
                password_locked_until = CASE WHEN password_failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE password_locked_until END
            WHERE id = ${user.id}
            RETURNING password_failed_attempts
          `;
          return { kind: "bad_password" as const, attempts: Number(failed[0]?.password_failed_attempts ?? 0) };
        }
        await tx`UPDATE users SET password_failed_attempts = 0, password_locked_until = NULL WHERE id = ${user.id}`;
      } else if (password) {
        return { kind: "setup_required" as const };
      }

      const lock = await tx`
        SELECT locked_until FROM login_otp_challenges
        WHERE tenant_id = ${tenantId} AND phone = ${phone} AND locked_until > now()
        ORDER BY created_at DESC LIMIT 1
      `;
      if (lock.length) return { kind: "locked" as const };

      const recent = await tx`
        SELECT id FROM login_otp_challenges
        WHERE tenant_id = ${tenantId} AND phone = ${phone}
          AND created_at > now() - interval '60 seconds'
        ORDER BY created_at DESC LIMIT 1
      `;
      if (recent.length) return { kind: "wait" as const };

      const count = await tx`
        SELECT count(*)::int AS total FROM login_otp_challenges
        WHERE tenant_id = ${tenantId} AND phone = ${phone}
          AND created_at > now() - interval '1 hour'
      `;
      if (Number(count[0]?.total ?? 0) >= 5) return { kind: "hour_limit" as const };

      const inserted = await tx`
        INSERT INTO login_otp_challenges(tenant_id, phone, otp_hash, expires_at)
        VALUES(${tenantId}, ${phone}, ${otpHash}, now() + interval '5 minutes')
        RETURNING id
      `;
      return { kind: "created" as const, challengeId: String(inserted[0].id) };
    });

    if (outcome.kind === "not_registered") {
      return NextResponse.json({ error: "This mobile number is not registered for this ERP. Ask the owner/admin to add it." }, { status: 404 });
    }
    if (outcome.kind === "password_required") return NextResponse.json({ error: "Enter your account password before requesting an OTP." }, { status: 400 });
    if (outcome.kind === "setup_required") return NextResponse.json({ error: "This account needs its first password setup. Sign in with OTP first, then create a password." }, { status: 409 });
    if (outcome.kind === "bad_password") return NextResponse.json({ error: outcome.attempts >= 5 ? "Too many incorrect passwords. Try again after 15 minutes." : "Incorrect password." }, { status: 401 });
    if (outcome.kind === "password_locked") return NextResponse.json({ error: "Password login is temporarily locked. Try again after 15 minutes." }, { status: 429 });
    if (outcome.kind === "locked") {
      return NextResponse.json({ error: "Too many incorrect OTP attempts. Try again after 15 minutes." }, { status: 429 });
    }
    if (outcome.kind === "wait") {
      return NextResponse.json({ error: "Please wait 60 seconds before requesting another OTP." }, { status: 429 });
    }
    if (outcome.kind === "hour_limit") {
      return NextResponse.json({ error: "OTP request limit reached. Try again later." }, { status: 429 });
    }

    const graphVersion = getServerEnv("WHATSAPP_GRAPH_VERSION") || "v27.0";
    let response: Response;
    try {
      response = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: phone.replace("+", ""),
          type: "template",
          template: {
            name: template,
            language: { code: getServerEnv("WHATSAPP_OTP_LANGUAGE") || "en_US" },
            components: [
              { type: "body", parameters: [{ type: "text", text: otp }] },
              { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: otp }] }
            ]
          }
        })
      });
    } catch {
      await db()`UPDATE login_otp_challenges SET consumed_at = now() WHERE id = ${outcome.challengeId} AND consumed_at IS NULL`;
      return NextResponse.json({ error: "WhatsApp could not send the OTP. Please try again later." }, { status: 502 });
    }

    if (!response.ok) {
      await db()`UPDATE login_otp_challenges SET consumed_at = now() WHERE id = ${outcome.challengeId} AND consumed_at IS NULL`;
      return NextResponse.json({ error: "WhatsApp could not send the OTP. Check the approved template and WhatsApp Business API settings." }, { status: 502 });
    }
    return NextResponse.json({ success: true, message: "OTP sent to your WhatsApp number. It expires in 5 minutes." });
  } catch {
    return NextResponse.json({ error: "Unable to send OTP. Check server and WhatsApp configuration." }, { status: 500 });
  }
}
