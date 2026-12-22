import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";
import { requireFeature } from "@/lib/features";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if ((from && !datePattern.test(from)) || (to && !datePattern.test(to))) {
    return NextResponse.json({ error: "Use valid YYYY-MM-DD report dates." }, { status: 400 });
  }
  const start = from || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const end = to || start;
  const branches = await db()`
    SELECT b.id,b.branch_code,b.name,b.town,b.active,
      (SELECT count(*)::int FROM users u WHERE u.tenant_id=b.tenant_id AND u.branch_id=b.id AND u.active=true AND u.disabled_at IS NULL) AS employee_count,
      (SELECT count(*)::int FROM sales s WHERE s.tenant_id=b.tenant_id AND s.branch_id=b.id AND s.status='completed'
        AND s.created_at >= (${start}::date::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND s.created_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AS bills,
      (SELECT COALESCE(sum(s.grand_total),0)::numeric(14,2) FROM sales s WHERE s.tenant_id=b.tenant_id AND s.branch_id=b.id AND s.status='completed'
        AND s.created_at >= (${start}::date::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND s.created_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AS sales_total,
      (SELECT COALESCE(sum(sp.amount),0)::numeric(14,2) FROM sale_payments sp JOIN sales s ON s.id=sp.sale_id AND s.tenant_id=sp.tenant_id
        WHERE s.tenant_id=b.tenant_id AND s.branch_id=b.id AND s.status='completed'
        AND sp.received_at >= (${start}::date::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND sp.received_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AS recorded_collections,
      (SELECT COALESCE(sum(s.discount),0)::numeric(14,2) FROM sales s WHERE s.tenant_id=b.tenant_id AND s.branch_id=b.id AND s.status='completed'
        AND s.created_at >= (${start}::date::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND s.created_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')) AS discounts,
      (SELECT count(*)::int FROM branch_inventory bi JOIN products p ON p.id=bi.product_id AND p.tenant_id=bi.tenant_id
        WHERE bi.tenant_id=b.tenant_id AND bi.branch_id=b.id AND p.active=true AND bi.quantity<=p.reorder_level) AS low_stock_items
    FROM branches b WHERE b.tenant_id=${session!.tenantId}
    ORDER BY b.branch_code
  `;
  const alerts = await db()`
    SELECT * FROM (
      SELECT 'high_discount'::text AS alert_type, s.id AS sale_id, s.invoice_no, s.bill_tracking_id,
        b.branch_code,b.name AS branch_name,u.id AS employee_id,u.full_name AS employee_name,
        s.created_at, 'Discount exceeded the company-configured staff discount limit.'::text AS detail,
        s.discount::numeric(14,2) AS amount
      FROM sales s JOIN branches b ON b.id=s.branch_id AND b.tenant_id=s.tenant_id
      LEFT JOIN users u ON u.id=s.created_by AND u.tenant_id=s.tenant_id
      WHERE s.tenant_id=${session!.tenantId} AND s.status='completed'
        AND s.discount > 0 AND s.discount > (s.subtotal+s.tax_total)*COALESCE((SELECT dp.max_discount_percent/100 FROM tenant_discount_policies dp WHERE dp.tenant_id=s.tenant_id),0.20)
        AND s.created_at >= (${start}::date::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND s.created_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
      UNION ALL
      SELECT 'payment_mismatch'::text, s.id,s.invoice_no,s.bill_tracking_id,
        b.branch_code,b.name,u.id,u.full_name,s.created_at,
        'Bill is marked paid but recorded payment entries are below the invoice total.'::text,
        (s.grand_total-COALESCE(p.paid,0))::numeric(14,2)
      FROM sales s JOIN branches b ON b.id=s.branch_id AND b.tenant_id=s.tenant_id
      LEFT JOIN users u ON u.id=s.created_by AND u.tenant_id=s.tenant_id
      LEFT JOIN (SELECT tenant_id,sale_id,sum(amount) AS paid FROM sale_payments GROUP BY tenant_id,sale_id) p
        ON p.tenant_id=s.tenant_id AND p.sale_id=s.id
      WHERE s.tenant_id=${session!.tenantId} AND s.status='completed' AND s.payment_status='paid'
        AND COALESCE(p.paid,0)+0.009<s.grand_total
        AND s.created_at >= (${start}::date::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND s.created_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
      UNION ALL
      SELECT 'stock_aggregate_mismatch'::text,NULL::uuid,NULL::text,NULL::text,
        b.branch_code,b.name,NULL::uuid,NULL::text,now(),
        'Sum of branch stock does not match the legacy business-wide product stock.'::text,
        abs(p.stock-COALESCE(x.total_quantity,0))::numeric(14,2)
      FROM products p
      JOIN branches b ON b.tenant_id=p.tenant_id AND b.branch_code='BR-001'
      LEFT JOIN (SELECT tenant_id,product_id,sum(quantity) AS total_quantity FROM branch_inventory GROUP BY tenant_id,product_id) x
        ON x.tenant_id=p.tenant_id AND x.product_id=p.id
      WHERE p.tenant_id=${session!.tenantId} AND p.active=true
        AND abs(p.stock-COALESCE(x.total_quantity,0))>0.001
    ) a ORDER BY created_at DESC LIMIT 100
  `;
  return NextResponse.json({ from: start, to: end, branches, alerts }, { headers: { "Cache-Control": "no-store" } });
}
