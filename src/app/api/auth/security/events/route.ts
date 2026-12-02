import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession({ allowMfaSetup: true });
  if (response) return response;
  const rows = await db().unsafe(
    `SELECT id, event_type AS "eventType", outcome, details,
            created_at AS "createdAt"
     FROM auth_security_events
     WHERE tenant_id = $1 AND ($3::boolean = true OR user_id = $2)
     ORDER BY created_at DESC
     LIMIT 100`,
    [session!.tenantId, session!.userId, ["owner", "admin"].includes(session!.role)]
  );
  return NextResponse.json({ events: rows }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
