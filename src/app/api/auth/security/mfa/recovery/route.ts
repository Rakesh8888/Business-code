import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin, requireSession } from "@/lib/http";
import { decryptTotpSecret, newRecoveryCodes, recoveryCodeHash, verifyTotp } from "@/lib/mfa";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  try {
    const body = await request.json();
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const rows = await db().unsafe(
      "SELECT mfa_enabled, totp_secret_encrypted FROM users WHERE id=$1 AND tenant_id=$2 AND active=true",
      [session!.userId, session!.tenantId]
    );
    if (rows[0]?.mfa_enabled !== true || !rows[0]?.totp_secret_encrypted) {
      return NextResponse.json({ error: "Enable authenticator MFA before rotating recovery codes." }, { status: 409 });
    }
    const rateScope = "mfa_recovery_rotate:" + session!.userId;
    const blocked = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1", [rateScope]);
    if (blocked.length) return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    let valid = false;
    try { valid = verifyTotp(decryptTotpSecret(String(rows[0].totp_secret_encrypted)), code); } catch {}
    if (!valid) {
      await db().unsafe(`INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,blocked_until,updated_at)
        VALUES($1,date_trunc('hour',now())+floor(extract(minute from now())/15)::int*interval '15 minutes',1,NULL,now())
        ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,
        blocked_until=CASE WHEN auth_rate_limits.attempts+1>=5 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,updated_at=now()`, [rateScope]);
      await db().unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES ($1,$2,'mfa.recovery_rotate','failure')",
        [session!.tenantId, session!.userId]
      );
      const lock = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1", [rateScope]);
      return NextResponse.json({ error: lock.length ? "Too many attempts. Try again in 15 minutes." : "Authenticator code is invalid or expired." }, { status: lock.length ? 429 : 403 });
    }
    await db().unsafe("DELETE FROM auth_rate_limits WHERE scope_key=$1", [rateScope]);
    const codes = newRecoveryCodes();
    await db().begin(async tx => {
      await tx`DELETE FROM auth_recovery_codes WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId}`;
      for (const value of codes) {
        await tx`INSERT INTO auth_recovery_codes (tenant_id,user_id,code_hash)
          VALUES (${session!.tenantId},${session!.userId},${recoveryCodeHash(value)})`;
      }
      await tx`UPDATE auth_sessions SET revoked_at=now(), revoke_reason='recovery_codes_rotated'
        WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId}
          AND id<>${session!.sessionId} AND revoked_at IS NULL`;
      await tx`INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome)
        VALUES (${session!.tenantId},${session!.userId},'mfa.recovery_rotate','success')`;
    });
    return NextResponse.json({ success: true, recoveryCodes: codes }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not rotate recovery codes. Please try again." }, { status: 500 });
  }
}
