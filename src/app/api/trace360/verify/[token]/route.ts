import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
    return NextResponse.json({ verified: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const rows = await db()`
    SELECT bill_tracking_id, invoice_no, branch_code, branch_name, branch_town,
      grand_total, payment_status, status, created_at
    FROM erp_bill_verification WHERE bill_verification_token=${token}::uuid LIMIT 1
  `;
  if (!rows.length) return NextResponse.json({ verified: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ verified: true, bill: rows[0] }, { headers: { "Cache-Control": "no-store" } });
}
