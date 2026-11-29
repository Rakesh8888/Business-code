import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/server-env";
import { createHash, timingSafeEqual } from "node:crypto";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { createSession } from "@/lib/session";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "nodejs";
const normalizePhone = (value: unknown) => {
  const raw = String(value ?? "").trim().replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : null;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const captcha = await verifyTurnstile(body.captchaToken, request);
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured. Ask the admin to add Cloudflare Turnstile keys." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please complete the CAPTCHA again." }, { status: 403 });
    const phone = normalizePhone(body.phone);
    const otp = String(body.otp ?? "").trim();
    if (!phone || !/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: "Enter a valid mobile number and 6-digit OTP." }, { status: 400 });
    }

    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const otpHashSecret = getServerEnv("OTP_HASH_SECRET");
    if (!tenantId) return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });
    if (!otpHashSecret || otpHashSecret.length < 32) {
      return NextResponse.json({ error: "Secure OTP configuration is incomplete. Ask the admin to configure OTP_HASH_SECRET." }, { status: 503 });
    }

    // Lock the challenge row so simultaneous requests cannot both consume one OTP.
    const outcome = await db().begin(async (tx: TransactionSql) => {
      const challenges = await tx`
        SELECT id, otp_hash FROM login_otp_challenges
        WHERE tenant_id = ${tenantId} AND phone = ${phone}
          AND consumed_at IS NULL AND expires_at > now()
          AND attempts < 3 AND (locked_until IS NULL OR locked_until <= now())
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
      `;
      const challenge = challenges[0];
      if (!challenge) return { kind: "invalid" as const };

      const expected = String(challenge.otp_hash);
      const actual = createHash("sha256")
        .update(tenantId + ":" + phone + ":" + otp + ":" + otpHashSecret)
        .digest("hex");
      const matches = expected.length === actual.length &&
        timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"));

      if (!matches) {
        const updated = await tx`
          UPDATE login_otp_challenges
          SET attempts = attempts + 1,
              locked_until = CASE WHEN attempts + 1 >= 3 THEN now() + interval '15 minutes' ELSE locked_until END
          WHERE id = ${challenge.id}
          RETURNING attempts
        `;
        return { kind: "incorrect" as const, attempts: Number(updated[0]?.attempts ?? 0) };
      }

      const users = await tx`
        SELECT id, tenant_id, role, password_hash FROM users
        WHERE tenant_id = ${tenantId} AND phone = ${phone} AND active = true
        LIMIT 1
      `;
      const user = users[0];
      if (!user) return { kind: "inactive" as const };

      await tx`
        UPDATE login_otp_challenges
        SET consumed_at = now()
        WHERE id = ${challenge.id} AND consumed_at IS NULL
      `;
      return {
        kind: "success" as const,
        user: { id: String(user.id), tenantId: String(user.tenant_id), role: String(user.role), passwordSetupRequired: !user.password_hash }
      };
    });

    if (outcome.kind === "invalid") {
      return NextResponse.json({ error: "OTP expired, already used or not found. Request a new OTP." }, { status: 401 });
    }
    if (outcome.kind === "incorrect") {
      return NextResponse.json({
        error: outcome.attempts >= 3 ? "Too many incorrect attempts. Try again after 15 minutes." : "Incorrect OTP. Please try again."
      }, { status: 401 });
    }
    if (outcome.kind === "inactive") {
      return NextResponse.json({ error: "This account is inactive or not registered." }, { status: 403 });
    }

    await createSession(outcome.user);
    return NextResponse.json({ success: true, role: outcome.user.role, passwordSetupRequired: outcome.user.passwordSetupRequired });
  } catch {
    return NextResponse.json({ error: "Unable to verify OTP. Check server configuration." }, { status: 500 });
  }
}
