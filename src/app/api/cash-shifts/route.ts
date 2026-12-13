import { NextRequest, NextResponse } from "next/server";
import type { TransactionSql } from "postgres";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = await db()`SELECT id, opening_cash AS "openingCash", opened_at AS "openedAt" FROM cashier_shifts WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId} AND status='open' ORDER BY opened_at DESC LIMIT 1`;
  return NextResponse.json({ openShift: rows[0] || null }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  try {
    const body = await request.json();
    const openingCash = Number(body.openingCash);
    if (!Number.isFinite(openingCash) || openingCash < 0 || openingCash > 1000000000) throw new Error("Enter a valid opening cash amount.");
    const result = await db().begin(async (tx: TransactionSql) => {
      const existing = await tx`SELECT id FROM cashier_shifts WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId} AND status='open' FOR UPDATE`;
      if (existing.length) throw new Error("You already have an open cashier shift. Close it before starting another.");
      const rows = await tx`INSERT INTO cashier_shifts(tenant_id,user_id,opening_cash) VALUES(${session!.tenantId},${session!.userId},${openingCash}) RETURNING id, opening_cash AS "openingCash", opened_at AS "openedAt"`;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "cash_shift.opened", entityType: "cashier_shift", entityId: String(rows[0].id), summary: `Cashier shift opened with ₹${openingCash.toFixed(2)} opening cash`, afterData: { openingCash } });
      return rows[0];
    });
    return NextResponse.json({ success: true, shift: result }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not open cashier shift." }, { status: 400 });
  }
}
