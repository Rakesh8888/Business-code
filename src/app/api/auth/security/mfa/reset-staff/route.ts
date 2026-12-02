import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin, requireSession } from "@/lib/http";
import { decryptTotpSecret, verifyTotp } from "@/lib/mfa";
import { verifyPassword } from "@/lib/password";

export const runtime = "nodejs";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  const { session, response } = await requireSession();
  if (response) return response;
  if (session!.role !== "owner") {
    return NextResponse.json({ error: "Only the Owner can reset another staff member's MFA." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId : "";
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const totpCode = typeof body.totpCode === "string" ? body.totpCode.trim() : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";

    if (!uuidPattern.test(targetUserId) || targetUserId === session!.userId) {
      return NextResponse.json({ error: "Choose a valid different staff account." }, { status: 400 });
    }
    if (!currentPassword || !/^\d{6}$/.test(totpCode)) {
      return NextResponse.json({ error: "Current Owner password and authenticator code are required." }, { status: 400 });
    }

    const rateScope = "owner_mfa_staff_reset:" + session!.userId;
    const activeBlock = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1", [rateScope]);
    if (activeBlock.length) return NextResponse.json({ error: "Too many failed recovery attempts. Try again in 15 minutes." }, { status: 429 });

    const ownerRows = await db().unsafe(
      "SELECT password_hash, mfa_enabled, totp_secret_encrypted FROM users WHERE id=$1 AND tenant_id=$2 AND active=true AND role='owner'",
      [session!.userId, session!.tenantId]
    );
    const owner = ownerRows[0];
    if (!owner?.password_hash || !(await verifyPassword(currentPassword, String(owner.password_hash)))) {
      await db().unsafe("INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,updated_at) VALUES($1,date_trunc('hour',now())+floor(extract(minute from now())/15)::int*interval '15 minutes',1,now()) ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,blocked_until=CASE WHEN auth_rate_limits.attempts+1>=5 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,updated_at=now()", [rateScope]);
      await db().unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES ($1,$2,'mfa.staff_reset','failure')",
        [session!.tenantId, session!.userId]
      );
      const locked = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1", [rateScope]);
      return NextResponse.json({ error: locked.length ? "Too many failed recovery attempts. Try again in 15 minutes." : "Owner password verification failed." }, { status: locked.length ? 429 : 401 });
    }
    let validTotp = false;
    try {
      validTotp = owner.mfa_enabled === true && !!owner.totp_secret_encrypted &&
        verifyTotp(decryptTotpSecret(String(owner.totp_secret_encrypted)), totpCode);
    } catch {}
    if (!validTotp) {
      await db().unsafe("INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,updated_at) VALUES($1,date_trunc('hour',now())+floor(extract(minute from now())/15)::int*interval '15 minutes',1,now()) ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,blocked_until=CASE WHEN auth_rate_limits.attempts+1>=5 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,updated_at=now()", [rateScope]);
      const locked = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1", [rateScope]);
      return NextResponse.json({ error: locked.length ? "Too many failed recovery attempts. Try again in 15 minutes." : "A valid Owner authenticator code is required." }, { status: locked.length ? 429 : 403 });
    }
    await db().unsafe("DELETE FROM auth_rate_limits WHERE scope_key=$1", [rateScope]);

    const result = await db().begin(async tx => {
      const targets = await tx`
        SELECT id, role FROM users
        WHERE id=${targetUserId} AND tenant_id=${session!.tenantId}
        FOR UPDATE
      `;
      if (!targets[0]) return "missing" as const;
      if (String(targets[0].role) !== "admin") return "protected" as const;

      await tx`
        UPDATE users SET mfa_enabled=false, totp_secret_encrypted=NULL, mfa_enrolled_at=NULL
        WHERE id=${targetUserId} AND tenant_id=${session!.tenantId}
      `;
      await tx`
        DELETE FROM auth_recovery_codes
        WHERE tenant_id=${session!.tenantId} AND user_id=${targetUserId}
      `;
      await tx`
        UPDATE auth_passkeys SET revoked_at=now()
        WHERE tenant_id=${session!.tenantId} AND user_id=${targetUserId} AND revoked_at IS NULL
      `;
      await tx`
        UPDATE auth_sessions SET revoked_at=now(), revoke_reason='owner_mfa_reset'
        WHERE tenant_id=${session!.tenantId} AND user_id=${targetUserId} AND revoked_at IS NULL
      `;
      await tx`
        INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details)
        VALUES (${session!.tenantId},${session!.userId},'mfa.staff_reset','success',
          ${JSON.stringify({ targetUserId, reason: reason || null, targetRole: String(targets[0].role) })}::jsonb)
      `;
      return "reset" as const;
    });

    if (result === "missing") return NextResponse.json({ error: "Staff account not found." }, { status: 404 });
    if (result === "protected") return NextResponse.json({ error: "This recovery route is restricted to Admin accounts; Owner and non-Admin accounts are protected." }, { status: 403 });
    return NextResponse.json({
      success: true,
      message: "Staff MFA was reset. All their sessions were signed out. They must sign in again and enroll MFA.",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not securely reset staff MFA. No recovery bypass was granted." }, { status: 500 });
  }
}
