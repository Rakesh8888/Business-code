import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import type { TransactionSql } from "postgres";
import { requireFeature } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "dues");
  if (disabled) return disabled;
  const customerId = request.nextUrl.searchParams.get("customerId");
  if (customerId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerId)) {
    return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 });
  }
  const rows = await db()`
    SELECT s.id AS "saleId", s.invoice_no AS "invoiceNo",
      s.customer_id AS "customerId", c.name AS "customerName",
      s.grand_total AS "billTotal",
      COALESCE(SUM(p.amount), 0)::numeric(14,2) AS "paidAmount",
      (s.grand_total - COALESCE(SUM(p.amount), 0))::numeric(14,2) AS "balanceDue",
      s.created_at AS "billDate"
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id AND c.tenant_id = s.tenant_id
    LEFT JOIN sale_payments p ON p.sale_id = s.id AND p.tenant_id = s.tenant_id
    WHERE s.tenant_id = ${session!.tenantId} AND s.status = 'completed'
      AND (${customerId}::uuid IS NULL OR s.customer_id = ${customerId}::uuid)
    GROUP BY s.id, c.name
    HAVING s.grand_total - COALESCE(SUM(p.amount), 0) > 0
    ORDER BY s.created_at DESC
    LIMIT 500
  `;
  const payments = await db()`
    SELECT p.id, p.sale_id AS "saleId", s.invoice_no AS "invoiceNo",
      s.customer_id AS "customerId", c.name AS "customerName",
      p.amount, p.payment_method AS "paymentMethod",
      p.reference_no AS "referenceNo", p.received_at AS "receivedAt"
    FROM sale_payments p
    JOIN sales s ON s.id = p.sale_id AND s.tenant_id = p.tenant_id
    LEFT JOIN customers c ON c.id = s.customer_id AND c.tenant_id = s.tenant_id
    WHERE p.tenant_id = ${session!.tenantId} AND s.status = 'completed'
      AND (${customerId}::uuid IS NULL OR s.customer_id = ${customerId}::uuid)
    ORDER BY p.received_at DESC
    LIMIT 500
  `;
  return NextResponse.json({ outstanding: rows, payments }, { headers: { "Cache-Control": "no-store", "Vary": "Cookie" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "dues");
  if (disabled) return disabled;
  try {
    const body = await request.json();
    const saleId = String(body.saleId || "");
    const amount = Number(body.amount);
    const method = String(body.paymentMethod || "cash");
    const referenceNo = String(body.referenceNo || "").trim() || null;
    if (!saleId || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
      return NextResponse.json({ error: "Valid saleId and payment amount are required." }, { status: 400 });
    }
    if (!["cash", "upi", "card", "bank", "other"].includes(method)) {
      return NextResponse.json({ error: "Unsupported payment method." }, { status: 400 });
    }
    const result = await db().begin(async (tx: TransactionSql) => {
      const sales = await tx`
        SELECT id, grand_total, status FROM sales
        WHERE id = ${saleId} AND tenant_id = ${session!.tenantId}
        FOR UPDATE
      `;
      if (!sales[0] || sales[0].status !== "completed") throw new Error("Only completed bills can receive payments.");
      if (method === "cash") {
        const shift = await tx.unsafe("SELECT id FROM cashier_shifts WHERE tenant_id=$1 AND user_id=$2 AND status='open' LIMIT 1 FOR UPDATE", [session!.tenantId, session!.userId]);
        if (!shift.length) throw new Error("Open your cashier shift before accepting cash payments.");
      }
      const paidRows = await tx`
        SELECT COALESCE(SUM(amount), 0)::numeric(14,2) AS paid
        FROM sale_payments WHERE sale_id = ${saleId} AND tenant_id = ${session!.tenantId}
      `;
      const due = Math.round((Number(sales[0].grand_total) - Number(paidRows[0].paid)) * 100) / 100;
      if (amount > due) throw new Error("Payment is greater than the remaining balance.");
      const inserted = await tx`
        INSERT INTO sale_payments(tenant_id, sale_id, amount, payment_method, reference_no, received_by)
        VALUES (${session!.tenantId}, ${saleId}, ${amount}, ${method}, ${referenceNo}, ${session!.userId})
        RETURNING id, sale_id AS "saleId", amount, payment_method AS "paymentMethod",
          reference_no AS "referenceNo", received_at AS "receivedAt"
      `;
      const newPaid = Math.round((Number(paidRows[0].paid) + amount) * 100) / 100;
      const newDue = Math.round((Number(sales[0].grand_total) - newPaid) * 100) / 100;
      await tx`
        UPDATE sales SET payment_status = ${newDue === 0 ? "paid" : newPaid > 0 ? "partial" : "due"}
        WHERE id = ${saleId} AND tenant_id = ${session!.tenantId}
      `;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "payment.received", entityType: "sale", entityId: saleId, summary: `Received ₹${amount.toFixed(2)} by ${method}`, afterData: { paymentId: inserted[0].id, amount, method, paidAmount: newPaid, balanceDue: newDue } });
      return { payment: inserted[0], paidAmount: newPaid, balanceDue: newDue };
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not record payment." },
      { status: 400 }
    );
  }
}
