import { NextRequest, NextResponse } from "next/server";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ saleId: string }> }) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  try {
    const { saleId } = await context.params;
    const body = await request.json();
    const reason = String(body.reason || "").trim().slice(0, 500);
    if (!reason || reason.length < 4) return NextResponse.json({ error: "Enter a cancellation reason (at least 4 characters)." }, { status: 400 });

    const result = await db().begin(async (tx: TransactionSql) => {
      const rows = await tx`SELECT id, invoice_no, status, grand_total, branch_id FROM sales WHERE id = ${saleId} AND tenant_id = ${session!.tenantId} AND (${session!.role === "manager" ? session!.userId : null}::uuid IS NULL OR branch_id=(SELECT branch_id FROM users WHERE id=${session!.userId} AND tenant_id=${session!.tenantId})) FOR UPDATE`;
      const sale = rows[0];
      if (!sale) throw new Error("Bill not found.");
      if (sale.status === "cancelled") throw new Error("This bill is already cancelled.");

      // Do not silently cancel a bill after its loyalty stamps have already funded a redeemed reward.
      // The reward has been consumed and cannot be clawed back automatically.
      const redeemedReward = await tx`SELECT e.id FROM loyalty_stamp_events e
        JOIN loyalty_cards c ON c.id=e.card_id AND c.tenant_id=e.tenant_id
        WHERE e.tenant_id=${session!.tenantId} AND e.sale_id=${saleId}
          AND e.reversed_at IS NULL AND c.status='redeemed'
        LIMIT 1 FOR UPDATE OF c`;
      if (redeemedReward.length) {
        throw new Error("This bill contributed stamps to an already redeemed reward. Resolve the reward with the Owner before cancelling this bill.");
      }

      const items = await tx`SELECT product_id, quantity, product_name FROM sale_items WHERE sale_id = ${saleId} AND tenant_id = ${session!.tenantId} FOR UPDATE`;
      for (const item of items) {
        await tx`UPDATE products SET stock = stock + ${item.quantity}, updated_at = now() WHERE id = ${item.product_id} AND tenant_id = ${session!.tenantId}`;
        await tx`INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES(${session!.tenantId},${sale.branch_id},${item.product_id},${item.quantity}) ON CONFLICT(tenant_id,branch_id,product_id) DO UPDATE SET quantity=branch_inventory.quantity+EXCLUDED.quantity,updated_at=now()`;
      }
      const paidRows = await tx`SELECT COALESCE(SUM(amount),0)::numeric(14,2) AS paid FROM sale_payments WHERE sale_id = ${saleId} AND tenant_id = ${session!.tenantId}`;
      const refundRows = await tx`SELECT COALESCE(SUM(amount),0)::numeric(14,2) AS refunded FROM sale_refunds WHERE sale_id = ${saleId} AND tenant_id = ${session!.tenantId}`;
      const refundable = Math.max(0, Number(paidRows[0].paid) - Number(refundRows[0].refunded));
      await tx`UPDATE sales SET status='cancelled', cancelled_at=now(), cancelled_by=${session!.userId}, cancellation_reason=${reason}, payment_status='due' WHERE id=${saleId} AND tenant_id=${session!.tenantId}`;
      await writeAudit(tx, {
        tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "sale.cancelled", entityType: "sale", entityId: saleId,
        summary: `Cancelled invoice ${sale.invoice_no}; stock restored; refundable amount ₹${refundable.toFixed(2)}`,
        beforeData: { status: "completed" },
        afterData: { status: "cancelled", reason, stockRestoredLines: items.length, refundableAmount: refundable }
      });
      return { invoiceNo: sale.invoice_no, refundableAmount: refundable, restoredLines: items.length };
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not cancel bill." }, { status: 400 });
  }
}
