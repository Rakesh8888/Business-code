import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
const statuses = new Set(["new","triaged","in_progress","fixed","released","closed","reopened"]);
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ platformAdmin: true });
  if (response) return response;
  const { id } = await context.params;
  try {
    const body = await request.json();
    const status = String(body.status || "");
    if (!statuses.has(status)) return NextResponse.json({ error: "Invalid ticket status." }, { status: 400 });
    const result = await db().begin(async tx => {
      const rows = await tx`SELECT id, tenant_id, status FROM bug_reports WHERE id=${id} FOR UPDATE`;
      if (!rows.length) return null;
      const tenantId = String(rows[0].tenant_id);
      await tx`UPDATE bug_reports SET status=${status}, updated_at=now() WHERE id=${id}`;
      await tx`INSERT INTO bug_report_events (tenant_id, bug_report_id, actor_user_id, event_type, safe_metadata)
        VALUES (${tenantId}, ${id}, ${session!.userId}, 'status_changed',
        jsonb_build_object('from', ${String(rows[0].status)}, 'to', ${status}))`;
      return { id, previousStatus: String(rows[0].status), status };
    });
    if (!result) return NextResponse.json({ error: "Bug report not found." }, { status: 404 });
    return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not update bug report." }, { status: 400 });
  }
}
