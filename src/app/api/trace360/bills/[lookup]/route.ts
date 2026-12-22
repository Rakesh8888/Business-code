import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";
import { requireFeature } from "@/lib/features";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ lookup: string }> }) {
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  const { lookup } = await context.params;
  const key = decodeURIComponent(lookup).trim().slice(0, 120);
  if (!key) return NextResponse.json({ error: "Enter an invoice number or tracking ID." }, { status: 400 });
  const rows = await db()`
    SELECT s.id, s.invoice_no, s.bill_tracking_id, s.pos_terminal_code, s.subtotal, s.tax_total,
      s.discount, s.grand_total, s.payment_method, s.payment_status, s.status,
      s.cancellation_reason, s.created_at, s.cancelled_at,
      b.id AS branch_id, b.branch_code, b.name AS branch_name, b.town AS branch_town,
      u.employee_code AS employee_id, u.id AS employee_user_id, u.full_name AS employee_name, u.role AS employee_role,
      COALESCE(p.paid,0)::numeric(14,2) AS paid_amount,
      COALESCE(r.refunded,0)::numeric(14,2) AS refunded_amount
    FROM sales s
    JOIN branches b ON b.id=s.branch_id AND b.tenant_id=s.tenant_id
    LEFT JOIN users u ON u.id=s.created_by AND u.tenant_id=s.tenant_id
    LEFT JOIN (SELECT sale_id,tenant_id,SUM(amount) AS paid FROM sale_payments GROUP BY sale_id,tenant_id) p
      ON p.sale_id=s.id AND p.tenant_id=s.tenant_id
    LEFT JOIN (SELECT sale_id,tenant_id,SUM(amount) AS refunded FROM sale_refunds GROUP BY sale_id,tenant_id) r
      ON r.sale_id=s.id AND r.tenant_id=s.tenant_id
    WHERE s.tenant_id=${session!.tenantId} AND (s.invoice_no=${key} OR s.bill_tracking_id=${key})
    LIMIT 1
  `;
  if (!rows.length) return NextResponse.json({ error: "Bill not found in this business account." }, { status: 404 });
  const sale = rows[0];
  if (session!.role === "manager") {
    const assigned = await db()`SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId} LIMIT 1`;
    if (!assigned[0] || assigned[0].branch_id !== sale.branch_id) return NextResponse.json({ error: "This bill belongs to another branch." }, { status: 403 });
  }
  return NextResponse.json({ bill: sale }, { headers: { "Cache-Control": "no-store" } });
}
