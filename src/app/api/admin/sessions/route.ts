import { NextResponse } from "next/server";
import { requireSession } from "@/lib/http";
import { db } from "@/lib/db";

export const runtime = "nodejs";

// Owner/Admin read-only view. Never return session IDs, cookies, or token hashes.
export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  const rows = await db().unsafe(
    `SELECT u.full_name AS "userName", u.email AS "userEmail", u.role,
            s.device_label AS "userAgent", s.created_at AS "createdAt",
            s.last_seen_at AS "lastSeenAt", s.expires_at AS "expiresAt"
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1 AND s.revoked_at IS NULL
       AND s.expires_at > now() AND s.last_seen_at > now() - interval '4 hours'
       AND u.active = true AND u.disabled_at IS NULL
     ORDER BY s.last_seen_at DESC
     LIMIT 100`,
    [session!.tenantId]
  );

  return NextResponse.json({ sessions: rows }, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
