import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";
const statuses = new Set(["new", "triaged", "in_progress", "fixed", "released", "closed", "reopened"]);

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { session, response } = await requireSession();
  if (response) return response;
  const { id } = await context.params;
  const rows = await db()`SELECT b.id, b.title, b.description, b.category, b.severity, b.status,
    b.app_version AS "appVersion", b.page_path AS "pagePath", b.created_at AS "createdAt",
    b.updated_at AS "updatedAt"
    FROM bug_reports b WHERE b.id=${id} AND b.tenant_id=${session!.tenantId}
    AND (b.reporter_user_id=${session!.userId} OR ${["owner","admin"].includes(session!.role)}) LIMIT 1`;
  if (!rows.length) return NextResponse.json({ error: "Bug report not found." }, { status: 404 });
  const events = await db()`SELECT e.event_type AS "eventType", e.safe_metadata AS metadata,
    e.created_at AS "createdAt", u.full_name AS "actorName"
    FROM bug_report_events e LEFT JOIN users u ON u.id=e.actor_user_id AND u.tenant_id=e.tenant_id
    WHERE e.bug_report_id=${id} AND e.tenant_id=${session!.tenantId}
    ORDER BY e.created_at ASC LIMIT 100`;
  return NextResponse.json({ report: rows[0], events }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const { id } = await context.params;
  try {
    const body = await request.json();
    const status = String(body.status || "");
    if (!statuses.has(status)) return NextResponse.json({ error: "Invalid ticket status." }, { status: 400 });
    const result = await db().begin(async tx => {
      const rows = await tx`SELECT id, status FROM bug_reports WHERE id=${id} AND tenant_id=${session!.tenantId} FOR UPDATE`;
      if (!rows.length) return null;
      await tx`UPDATE bug_reports SET status=${status}, updated_at=now()
        WHERE id=${id} AND tenant_id=${session!.tenantId}`;
      await tx`INSERT INTO bug_report_events (tenant_id, bug_report_id, actor_user_id, event_type, safe_metadata)
        VALUES (${session!.tenantId}, ${id}, ${session!.userId}, 'status_changed',
        jsonb_build_object('from', ${String(rows[0].status)}, 'to', ${status}))`;
      return { id, previousStatus: rows[0].status, status };
    });
    if (!result) return NextResponse.json({ error: "Bug report not found." }, { status: 404 });
    return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not update bug report." }, { status: 400 });
  }
}
