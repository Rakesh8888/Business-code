import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin, requireSession } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";
import { decryptTotpSecret, verifyTotp } from "@/lib/mfa";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ allowMfaSetup: true });
  if (response) return response;
  try {
    const body = await request.json();
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    const totpCode = typeof body.totpCode === "string" ? body.totpCode : "";
    if (newPassword.length < 12 || newPassword.length > 128 ||
        !/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      return NextResponse.json({ error: "Use 12–128 characters with uppercase, lowercase, number and symbol." }, { status: 400 });
    }
    if (currentPassword === newPassword) {
      return NextResponse.json({ error: "New password must be different from the current password." }, { status: 400 });
    }
    const rows = await db().unsafe(
      "SELECT password_hash, mfa_enabled, totp_secret_encrypted FROM users WHERE id=$1 AND tenant_id=$2 AND active=true",
      [session!.userId, session!.tenantId]
    );
    if (!rows[0]?.password_hash || !(await verifyPassword(currentPassword, String(rows[0].password_hash)))) {
      await db().unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES ($1,$2,'password.change','failure')",
        [session!.tenantId, session!.userId]
      );
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 401 });
    }
    if (rows[0].mfa_enabled === true) {
      let valid = false;
      try {
        valid = !!rows[0].totp_secret_encrypted && verifyTotp(decryptTotpSecret(String(rows[0].totp_secret_encrypted)), totpCode);
      } catch {}
      if (!valid) return NextResponse.json({ error: "A valid authenticator code is required to change this password." }, { status: 403 });
    }
    const nextHash = await hashPassword(newPassword);
    await db().begin(async tx => {
      await tx`UPDATE users SET password_hash=${nextHash}, password_changed_at=now(), password_failed_attempts=0, password_locked_until=NULL
        WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
      await tx`UPDATE auth_sessions SET revoked_at=now(), revoke_reason='password_changed'
        WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId}
          AND id<>${session!.sessionId} AND revoked_at IS NULL`;
      await tx`INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome)
        VALUES (${session!.tenantId},${session!.userId},'password.change','success')`;
    });
    return NextResponse.json({ success: true, message: "Password updated. Other devices have been signed out." }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not change password. Please try again." }, { status: 500 });
  }
}
