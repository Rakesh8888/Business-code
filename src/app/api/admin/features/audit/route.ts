import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const rows = await db()`
    SELECT a.id, a.feature_key AS "featureKey",
      a.old_enabled AS "oldEnabled", a.new_enabled AS "newEnabled",
      a.created_at AS "createdAt",
      COALESCE(u.full_name, u.email, 'Unknown user') AS "changedBy"
    FROM tenant_feature_audit a
    LEFT JOIN users u ON u.id = a.changed_by AND u.tenant_id = a.tenant_id
    WHERE a.tenant_id = ${session!.tenantId}
    ORDER BY a.created_at DESC
    LIMIT 100
  `;
  return NextResponse.json({ events: rows }, { headers: { "Cache-Control": "no-store" } });
}
