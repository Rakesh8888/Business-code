import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";
const managers = ["owner", "admin"];

export async function GET() {
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  const tenantId = session!.tenantId;
  const rows = await db`
    WITH source_records AS (
      SELECT 'sales'::text AS record_type, s.id::text AS record_id, s.document_date AS record_date FROM sales s WHERE s.tenant_id=${tenantId}
      UNION ALL SELECT 'sale_items', i.id::text, s.document_date FROM sale_items i JOIN sales s ON s.id=i.sale_id AND s.tenant_id=i.tenant_id WHERE i.tenant_id=${tenantId}
      UNION ALL SELECT 'sale_payments', p.id::text, s.document_date FROM sale_payments p JOIN sales s ON s.id=p.sale_id AND s.tenant_id=p.tenant_id WHERE p.tenant_id=${tenantId}
      UNION ALL SELECT 'sale_refunds', r.id::text, s.document_date FROM sale_refunds r JOIN sales s ON s.id=r.sale_id AND s.tenant_id=r.tenant_id WHERE r.tenant_id=${tenantId}
      UNION ALL SELECT 'purchases', p.id::text, p.document_date FROM purchases p WHERE p.tenant_id=${tenantId}
      UNION ALL SELECT 'purchase_items', i.id::text, p.document_date FROM purchase_items i JOIN purchases p ON p.id=i.purchase_id AND p.tenant_id=i.tenant_id WHERE i.tenant_id=${tenantId}
      UNION ALL SELECT 'expenses', e.id::text, e.spent_on FROM expenses e WHERE e.tenant_id=${tenantId}
    ), mapped AS (
      SELECT s.record_type,s.record_id,s.record_date,f.financial_year,f.annual_return_due_date,
        CASE WHEN f.id IS NOT NULL THEN (f.annual_return_due_date + interval '72 months')::date ELSE NULL END AS ordinary_retention_deadline
      FROM source_records s
      LEFT JOIN gst_financial_years f ON f.tenant_id=${tenantId}
        AND s.record_date BETWEEN f.start_date AND f.end_date
    )
    SELECT COALESCE(financial_year,'UNMAPPED') AS financial_year,
      record_type,count(*)::int AS total_records,
      count(*) FILTER (WHERE record_date IS NULL)::int AS missing_document_date_records,
      count(*) FILTER (WHERE record_date IS NOT NULL AND financial_year IS NULL)::int AS date_outside_configured_fy,
      min(annual_return_due_date) AS annual_return_due_date,
      min(ordinary_retention_deadline) AS ordinary_retention_deadline
    FROM mapped GROUP BY financial_year,record_type
    ORDER BY financial_year DESC,record_type
  `;
  const years = await db`SELECT financial_year,start_date,end_date,annual_return_due_date,due_date_basis,due_date_reference,confirmed_by FROM gst_financial_years WHERE tenant_id=${tenantId} ORDER BY start_date DESC`;
  return NextResponse.json({
    financialYears: years,
    report: rows,
    deadlineRule: "annual_return_due_date_plus_72_months",
    deletionEnabled: false,
    note: "Legacy sales and purchases without document_date remain unmapped. Sale line items, payments and refunds inherit the parent sale document date. Purchase items inherit the purchase document date. Expenses use spent_on. This report does not certify legal expiry or account for appeals, investigations, extensions or other retention duties."
  }, { headers: { "Cache-Control": "no-store" } });
}
