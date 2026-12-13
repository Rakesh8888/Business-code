import { NextRequest, NextResponse } from "next/server";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  try {
    const body = await request.json();
    const countedCash = Number(body.countedCash);
    const closeNote = String(body.note || "").trim().slice(0, 500) || null;
    if (!Number.isFinite(countedCash) || countedCash < 0 || countedCash > 1000000000) throw new Error("Enter a valid counted cash amount.");
    const result = await db().begin(async (tx: TransactionSql) => {
      const rows = await tx`SELECT id, opening_cash FROM cashier_shifts WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId} AND status='open' FOR UPDATE`;
      const shift = rows[0];
      if (!shift) throw new Error("No open cashier shift was found.");
      const receivedRows = await tx`SELECT COALESCE(SUM(amount),0)::numeric(14,2) AS total FROM sale_payments WHERE tenant_id=${session!.tenantId} AND received_by=${session!.userId} AND payment_method='cash' AND received_at >= (SELECT opened_at FROM cashier_shifts WHERE id=${shift.id}) AND received_at <= now()`;
      const refundRows = await tx`SELECT COALESCE(SUM(amount),0)::numeric(14,2) AS total FROM sale_refunds WHERE tenant_id=${session!.tenantId} AND created_by=${session!.userId} AND payment_method='cash' AND created_at >= (SELECT opened_at FROM cashier_shifts WHERE id=${shift.id}) AND created_at <= now()`;
      const received = Number(receivedRows[0].total);
      const refunded = Number(refundRows[0].total);
      const expected = Math.round((Number(shift.opening_cash)+received-refunded)*100)/100;
      const variance = Math.round((countedCash-expected)*100)/100;
      await tx`UPDATE cashier_shifts SET status='closed', closed_at=now(), cash_received=${received}, cash_refunded=${refunded}, expected_cash=${expected}, counted_cash=${countedCash}, variance=${variance}, close_note=${closeNote} WHERE id=${shift.id} AND tenant_id=${session!.tenantId}`;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "cash_shift.closed", entityType: "cashier_shift", entityId: String(shift.id), summary: `Cashier shift closed; expected ₹${expected.toFixed(2)}, counted ₹${countedCash.toFixed(2)}, variance ₹${variance.toFixed(2)}`, afterData: { openingCash: Number(shift.opening_cash), cashReceived: received, cashRefunded: refunded, expectedCash: expected, countedCash, variance, note: closeNote } });
      return { openingCash: Number(shift.opening_cash), cashReceived: received, cashRefunded: refunded, expectedCash: expected, countedCash, variance };
    });
    return NextResponse.json({ success: true, summary: result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not close cashier shift." }, { status: 400 });
  }
}
