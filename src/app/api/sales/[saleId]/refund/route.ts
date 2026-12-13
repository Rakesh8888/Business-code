import { NextRequest, NextResponse } from "next/server";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ saleId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const { saleId } = await context.params;
    const body = await request.json();
    const amount = Number(body.amount);
    const method = String(body.paymentMethod || "cash");
    const referenceNo = String(body.referenceNo || "").trim().slice(0, 120) || null;
    const reason = String(body.reason || "").trim().slice(0, 500);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) throw new Error("Enter a valid refund amount.");
    if (!["cash","upi","card","bank","other"].includes(method)) throw new Error("Unsupported refund method.");
    if (reason.length < 4) throw new Error("Enter a refund reason (at least 4 characters).");

    const result = await db().begin(async (tx: TransactionSql) => {
      const rows = await tx`SELECT id, invoice_no, status FROM sales WHERE id=${saleId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
      const sale = rows[0];
      if (!sale || sale.status !== "cancelled") throw new Error("Only a cancelled bill can be refunded.");
      const totals = await tx`SELECT COALESCE((SELECT SUM(amount) FROM sale_payments WHERE sale_id=${saleId} AND tenant_id=${session!.tenantId}),0)::numeric(14,2) AS paid, COALESCE((SELECT SUM(amount) FROM sale_refunds WHERE sale_id=${saleId} AND tenant_id=${session!.tenantId}),0)::numeric(14,2) AS refunded`;
      const remaining = Math.round((Number(totals[0].paid)-Number(totals[0].refunded))*100)/100;
      if (method === "cash") {
        const shift = await tx.unsafe("SELECT id FROM cashier_shifts WHERE tenant_id=$1 AND user_id=$2 AND status='open' LIMIT 1 FOR UPDATE", [session!.tenantId, session!.userId]);
        if (!shift.length) throw new Error("Open your cashier shift before recording a cash refund.");
      }
      if (amount > remaining) throw new Error("Refund cannot exceed the amount actually collected and not yet refunded.");
      const inserted = await tx`INSERT INTO sale_refunds(tenant_id,sale_id,amount,payment_method,reference_no,reason,created_by) VALUES(${session!.tenantId},${saleId},${amount},${method},${referenceNo},${reason},${session!.userId}) RETURNING id`;
      await writeAudit(tx, {
        tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "sale.refund_paid", entityType: "sale", entityId: saleId,
        summary: `Recorded refund ₹${amount.toFixed(2)} for invoice ${sale.invoice_no}`,
        afterData: { refundId: inserted[0].id, amount, method, referenceNo, remainingAfter: Math.round((remaining-amount)*100)/100 }
      });
      return { refundId: inserted[0].id, remainingRefundable: Math.round((remaining-amount)*100)/100 };
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not record refund." }, { status: 400 });
  }
}
