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
    let valid = false;
    try { valid = verifyTotp(decryptTotpSecret(String(rows[0].totp_secret_encrypted)), code); } catch {}
    if (!valid) {
      await db().unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES ($1,$2,'mfa.recovery_rotate','failure')",
        [session!.tenantId, session!.userId]
      );
      return NextResponse.json({ error: "Authenticator code is invalid or expired." }, { status: 403 });
    }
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
