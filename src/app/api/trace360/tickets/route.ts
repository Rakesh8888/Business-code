import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { requireFeature } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  const status = request.nextUrl.searchParams.get("status");
  const branch = request.nextUrl.searchParams.get("branchId");
  const rows = await db()`
    SELECT t.id,t.ticket_no,t.category,t.priority,t.status,t.title,t.description,t.resolution_note,t.created_at,t.updated_at,t.resolved_at,
      b.branch_code,b.name AS branch_name,b.town AS branch_town,
      s.invoice_no,s.bill_tracking_id,
      creator.id AS creator_employee_id,creator.full_name AS creator_name,
      assignee.id AS assigned_employee_id,assignee.full_name AS assigned_name
    FROM incident_tickets t
    JOIN branches b ON b.id=t.branch_id AND b.tenant_id=t.tenant_id
    JOIN users creator ON creator.id=t.created_by AND creator.tenant_id=t.tenant_id
    LEFT JOIN users assignee ON assignee.id=t.assigned_to AND assignee.tenant_id=t.tenant_id
    LEFT JOIN sales s ON s.id=t.sale_id AND s.tenant_id=t.tenant_id
    WHERE t.tenant_id=${session!.tenantId}
      AND (${status || null}::text IS NULL OR t.status=${status || null})
      AND (${branch || null}::uuid IS NULL OR t.branch_id=${branch || null}::uuid)
      AND (${session!.role === "manager" ? session!.userId : null}::uuid IS NULL OR t.branch_id=(SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}))
    ORDER BY CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,t.created_at DESC
    LIMIT 200
  `;
  return NextResponse.json({ tickets: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body = await request.json();
    const title = String(body.title || "").trim().slice(0, 160);
    const description = String(body.description || "").trim().slice(0, 4000);
    const category = String(body.category || "other");
    const priority = String(body.priority || "normal");
    const allowedCategories = ["billing_mismatch","discount_anomaly","refund_review","stock_variance","payment_mismatch","staff_conduct","other"];
    if (title.length < 4 || description.length < 4 || !allowedCategories.includes(category) || !["low","normal","high","critical"].includes(priority)) {
      return NextResponse.json({ error: "Enter a valid ticket title, description, category and priority." }, { status: 400 });
    }
    const created = await db().begin(async tx => {
      const actor = await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
      if (!actor[0]?.branch_id) throw new Error("Your employee account is not assigned to a branch.");
      const saleId = body.saleId ? String(body.saleId) : null;
      if (saleId) {
        const sale = await tx`SELECT id FROM sales WHERE id=${saleId} AND tenant_id=${session!.tenantId} AND branch_id=${actor[0].branch_id} LIMIT 1`;
        if (!sale.length) throw new Error("The referenced bill does not belong to your assigned branch.");
      }
      const ticketNo = "TKT-" + new Date().toISOString().slice(0,10).replaceAll("-","") + "-" + crypto.randomUUID().slice(0,8).toUpperCase();
      const rows = await tx`INSERT INTO incident_tickets(tenant_id,branch_id,ticket_no,category,priority,sale_id,title,description,created_by)
        VALUES(${session!.tenantId},${actor[0].branch_id},${ticketNo},${category},${priority},${saleId},${title},${description},${session!.userId})
        RETURNING id,ticket_no,category,priority,status,title,created_at`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.ticket.created",entityType:"incident_ticket",entityId:String(rows[0].id),summary:"Created incident ticket "+ticketNo,afterData:rows[0]});
      return rows[0];
    });
    return NextResponse.json({ ticket: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create ticket." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body = await request.json();
    const ticketId = typeof body.ticketId === "string" ? body.ticketId : "";
    const nextStatus = String(body.status || "");
    const resolutionNote = typeof body.resolutionNote === "string" ? body.resolutionNote.trim().slice(0, 2000) : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ticketId) ||
        !["open", "investigating", "resolved", "dismissed"].includes(nextStatus) ||
        (nextStatus === "resolved" && resolutionNote.length < 4)) {
      return NextResponse.json({ error: "Provide a valid ticket, status and resolution note." }, { status: 400 });
    }
    const result = await db().begin(async tx => {
      const rows = await tx`SELECT id,branch_id,status FROM incident_tickets WHERE id=${ticketId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
      if (!rows.length) return { kind: "missing" as const };
      if (session!.role === "manager") {
        const actor = await tx`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
        if (!actor[0] || actor[0].branch_id !== rows[0].branch_id) return { kind: "forbidden" as const };
      }
      const updated = await tx`UPDATE incident_tickets
        SET status=${nextStatus}, resolution_note=CASE WHEN ${nextStatus}='resolved' THEN ${resolutionNote} ELSE resolution_note END,
            resolved_at=CASE WHEN ${nextStatus} IN ('resolved','dismissed') THEN now() ELSE NULL END,
            updated_at=now()
        WHERE id=${ticketId} AND tenant_id=${session!.tenantId}
        RETURNING id,ticket_no,status,resolution_note,updated_at,resolved_at`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.ticket.updated",entityType:"incident_ticket",entityId:ticketId,summary:"Updated ticket "+String(updated[0].ticket_no)+" to "+nextStatus,beforeData:{status:rows[0].status},afterData:updated[0]});
      return { kind: "updated" as const, ticket: updated[0] };
    });
    if (result.kind === "missing") return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    if (result.kind === "forbidden") return NextResponse.json({ error: "This ticket belongs to another branch." }, { status: 403 });
    return NextResponse.json({ success: true, ticket: result.ticket }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update ticket." }, { status: 400 });
  }
}
