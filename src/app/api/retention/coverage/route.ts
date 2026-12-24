import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";
const managers = ["owner", "admin"];

// Read-only inventory. It deliberately does not infer GST FY or annual-return
// due dates from created_at/spent_on, and it never marks records for deletion.
export async function GET() {
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  const tenantId = session!.tenantId;

  const rows = await db`
    SELECT 'sales'::text AS record_type, count(*)::int AS total_records,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=s.tenant_id AND r.record_type='sales'
          AND r.record_id=s.id::text AND h.status <> 'released'
      ))::int AS active_held_records
    FROM sales s WHERE s.tenant_id=${tenantId}
    UNION ALL
    SELECT 'sale_items', count(*)::int,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=i.tenant_id AND r.record_type='sale_items'
          AND r.record_id=i.id::text AND h.status <> 'released'
      ))::int
    FROM sale_items i WHERE i.tenant_id=${tenantId}
    UNION ALL
    SELECT 'purchases', count(*)::int,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=p.tenant_id AND r.record_type='purchases'
          AND r.record_id=p.id::text AND h.status <> 'released'
      ))::int
    FROM purchases p WHERE p.tenant_id=${tenantId}
    UNION ALL
    SELECT 'purchase_items', count(*)::int,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=i.tenant_id AND r.record_type='purchase_items'
          AND r.record_id=i.id::text AND h.status <> 'released'
      ))::int
    FROM purchase_items i WHERE i.tenant_id=${tenantId}
    UNION ALL
    SELECT 'sale_payments', count(*)::int,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=p.tenant_id AND r.record_type='sale_payments'
          AND r.record_id=p.id::text AND h.status <> 'released'
      ))::int
    FROM sale_payments p WHERE p.tenant_id=${tenantId}
    UNION ALL
    SELECT 'sale_refunds', count(*)::int,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=r0.tenant_id AND r.record_type='sale_refunds'
          AND r.record_id=r0.id::text AND h.status <> 'released'
      ))::int
    FROM sale_refunds r0 WHERE r0.tenant_id=${tenantId}
    UNION ALL
    SELECT 'expenses', count(*)::int,
      count(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM legal_hold_records r JOIN legal_holds h
          ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
        WHERE r.tenant_id=e.tenant_id AND r.record_type='expenses'
          AND r.record_id=e.id::text AND h.status <> 'released'
      ))::int
    FROM expenses e WHERE e.tenant_id=${tenantId}
    ORDER BY record_type
  `;

  const summary = rows.map((row: any) => ({
    recordType: String(row.record_type),
    totalRecords: Number(row.total_records),
    activeHeldRecords: Number(row.active_held_records),
    notCoveredByActiveHold: Math.max(0, Number(row.total_records) - Number(row.active_held_records)),
  }));
  return NextResponse.json({
    summary,
    totalRecords: summary.reduce((sum, row) => sum + row.totalRecords, 0),
    activeHeldRecords: summary.reduce((sum, row) => sum + row.activeHeldRecords, 0),
    deadlineBasis: "missing_fiscal_year_and_annual_return_due_date",
    deletionEnabled: false,
    note: "Coverage counts only the seven supported record tables. It does not determine legal retention expiry. GST financial-year and annual-return due-date mapping is not yet stored on source records; created_at is not a substitute."
  }, { headers: { "Cache-Control": "no-store" } });
}
