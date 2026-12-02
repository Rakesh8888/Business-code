import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession({ allowMfaSetup: true });
  if (response) return response;
  const rows = await db().unsafe(
    `SELECT id, device_label AS "deviceLabel", user_agent AS "userAgent",
            created_at AS "createdAt", last_seen_at AS "lastSeenAt",
            expires_at AS "expiresAt", (id = $3) AS "current"
     FROM auth_sessions
     WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY last_seen_at DESC
     LIMIT 50`,
    [session!.tenantId, session!.userId, session!.sessionId]
  );
  return NextResponse.json({ sessions: rows }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function DELETE(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ allowMfaSetup: true });
  if (response) return response;
  try {
    const body = await request.json().catch(() => ({}));
    const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
    const revokeAll = body.revokeAll === true;
    if (!sessionId && !revokeAll) {
      return NextResponse.json({ error: "Choose a session to revoke." }, { status: 400 });
    }
    if (revokeAll) {
      await db().unsafe(
        `UPDATE auth_sessions SET revoked_at = now(), revoke_reason = 'user_revoke_all'
         WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL AND id <> $3`,
        [session!.tenantId, session!.userId, session!.sessionId]
      );
    } else {
      const changed = await db().unsafe(
        `UPDATE auth_sessions SET revoked_at = now(), revoke_reason = 'user_remote_logout'
         WHERE id = $1 AND tenant_id = $2 AND user_id = $3 AND id <> $4 AND revoked_at IS NULL
         RETURNING id`,
        [sessionId, session!.tenantId, session!.userId, session!.sessionId]
      );
      if (!changed.length) return NextResponse.json({ error: "Session not found or cannot revoke the current session here." }, { status: 404 });
    }
    await db().unsafe(
      `INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, details)
       VALUES ($1, $2, $3, 'success', $4::jsonb)`,
      [session!.tenantId, session!.userId, revokeAll ? "sessions.revoke_others" : "session.revoke", JSON.stringify({ sessionId: sessionId || null })]
    );
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not revoke the selected session." }, { status: 500 });
  }
}
