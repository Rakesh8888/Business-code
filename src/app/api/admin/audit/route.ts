import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/http";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const limit = Math.min(200, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 100)));
  const action = request.nextUrl.searchParams.get("action");
  const rows = await db().unsafe(
    `SELECT a.id, a.actor_user_id AS "actorUserId", u.full_name AS "actorName",
       u.email AS "actorEmail", a.actor_role AS "actorRole", a.action,
       a.entity_type AS "entityType", a.entity_id AS "entityId", a.summary,
       a.before_data AS "beforeData", a.after_data AS "afterData",
       a.created_at AS "createdAt"
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
     WHERE a.tenant_id = $1 AND ($2::text IS NULL OR a.action = $2)
     ORDER BY a.created_at DESC LIMIT $3`,
    [session!.tenantId, action, limit]
  );
  return NextResponse.json({ events: rows }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
