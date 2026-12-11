import { NextRequest, NextResponse } from "next/server";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { verifyTurnstile } from "@/lib/turnstile";
import { verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/session";
import { setMfaChallenge } from "@/lib/mfa";
import { requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const body = await request.json();
    const captcha = await verifyTurnstile(body.captchaToken, request);
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please try again." }, { status: 403 });

    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    if (!tenantId) return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });

    const email = String(body.email ?? "").trim().toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 10 || password.length > 128) {
      return NextResponse.json({ error: "Enter a valid email address and password." }, { status: 400 });
    }

    const outcome = await db().begin(async (tx: TransactionSql) => {
      const rows = await tx`
        SELECT id, tenant_id, role, password_hash, password_failed_attempts, password_locked_until, mfa_enabled
        FROM users
        WHERE tenant_id = ${tenantId} AND lower(email) = ${email} AND active = true
        LIMIT 1 FOR UPDATE
      `;
      const user = rows[0];
      if (!user) {
        await tx`INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, user_agent, details)
          VALUES (${tenantId}, NULL, 'login.password', 'failure', ${request.headers.get("user-agent") || ""}, ${JSON.stringify({ method: "password", accountMatched: false })}::jsonb)`;
        return { kind: "invalid" as const };
      }
      if (user.password_locked_until && new Date(String(user.password_locked_until)).getTime() > Date.now()) {
        return { kind: "locked" as const };
      }
      if (!user.password_hash) return { kind: "invalid" as const };

      const valid = await verifyPassword(password, String(user.password_hash));
      if (!valid) {
        const updated = await tx`
          UPDATE users
          SET password_failed_attempts = LEAST(password_failed_attempts + 1, 5),
              password_locked_until = CASE WHEN password_failed_attempts + 1 >= 5 THEN now() + interval '15 minutes' ELSE password_locked_until END
          WHERE id = ${user.id}
          RETURNING password_failed_attempts
        `;
        const blocked = Number(updated[0]?.password_failed_attempts ?? 0) >= 5;
        await tx`INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, user_agent, details)
          VALUES (${user.tenant_id}, ${user.id}, 'login.password', ${blocked ? "blocked" : "failure"}, ${request.headers.get("user-agent") || ""}, ${JSON.stringify({ method: "password" })}::jsonb)`;
        if (blocked) {
          await tx`INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, user_agent, details)
            VALUES (${user.tenant_id}, ${user.id}, 'login.suspicious', 'blocked', ${request.headers.get("user-agent") || ""}, ${JSON.stringify({ method: "password", reason: "repeated_failed_attempts" })}::jsonb)`;
        }
        return { kind: blocked ? "locked" as const : "invalid" as const };
      }

      if (["owner", "admin"].includes(String(user.role))) return { kind: "otp_required" as const };
      await tx`UPDATE users SET password_failed_attempts = 0, password_locked_until = NULL WHERE id = ${user.id}`;
      return { kind: "success" as const, user: { id: String(user.id), tenantId: String(user.tenant_id), role: String(user.role), mfaEnabled: false, mfaSetupRequired: false } };
    });

    if (outcome.kind === "otp_required") return NextResponse.json({ error: "Owner and Admin accounts must sign in with their registered mobile number and SMS OTP." }, { status: 403 });
    if (outcome.kind === "locked") return NextResponse.json({ error: "Too many incorrect login attempts. Try again after 15 minutes." }, { status: 429 });
    if (outcome.kind !== "success") return NextResponse.json({ error: "Email or password is incorrect, or the account is inactive." }, { status: 401 });

    if (outcome.user.mfaEnabled) {
      await setMfaChallenge(outcome.user);
      await db().unsafe(
        `INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, user_agent, details)
         VALUES ($1, $2, 'login.password', 'success', $3, $4::jsonb)`,
        [outcome.user.tenantId, outcome.user.id, request.headers.get("user-agent") || "", JSON.stringify({ method: "password", mfaPending: true })]
      );
      return NextResponse.json({ success: false, mfaRequired: true }, { status: 202, headers: { "Cache-Control": "no-store, max-age=0" } });
    }
    await createSession(outcome.user, { userAgent: request.headers.get("user-agent"), deviceLabel: request.headers.get("user-agent") });
    await db().unsafe(
      `INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, user_agent, details)
       VALUES ($1, $2, 'login.password', 'success', $3, $4::jsonb)`,
      [outcome.user.tenantId, outcome.user.id, request.headers.get("user-agent") || "", JSON.stringify({ method: "password" })]
    );
    return NextResponse.json({ success: true, role: outcome.user.role, mfaSetupRequired: outcome.user.mfaSetupRequired }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Unable to sign in. Please try again." }, { status: 500 });
  }
}
