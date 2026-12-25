import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin, isValidDateOnly } from "@/lib/http";
import { requireFeature } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const managementRoles = ["owner", "admin", "manager"];

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "expenses");
  if (disabled) return disabled;
  if (!managementRoles.includes(session!.role)) {
    return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  }

  const rows = await db()`
    SELECT id, category, amount, note, spent_on, created_at
    FROM expenses
    WHERE tenant_id = ${session!.tenantId}
    ORDER BY spent_on DESC, created_at DESC
    LIMIT 200
  `;
  return NextResponse.json({ expenses: rows }, { headers: { "Cache-Control": "no-store", "Vary": "Cookie" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "expenses");
  if (disabled) return disabled;
  if (!managementRoles.includes(session!.role)) {
    return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const category = String(body.category || "").trim();
    const amount = Number(body.amount);
    if (!category || category.length > 120 || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
      return NextResponse.json({ error: "Enter a valid expense category and positive amount." }, { status: 400 });
    }

    const spentOn = body.spentOn ? String(body.spentOn) : new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn) || !isValidDateOnly(spentOn)) {
      return NextResponse.json({ error: "Enter a valid expense date." }, { status: 400 });
    }

    const note = body.note == null ? null : String(body.note).trim().slice(0, 1000);
    const rows = await db().begin(async tx => {
      const created = await tx`
        INSERT INTO expenses(tenant_id, category, amount, note, spent_on)
        VALUES (${session!.tenantId}, ${category}, ${amount}, ${note}, ${spentOn}::date)
        RETURNING id, category, amount, note, spent_on
      `;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "expense.created", entityType: "expense", entityId: String(created[0].id), summary: `Recorded ${category} expense of ₹${amount.toFixed(2)}`, afterData: created[0] });
      return created;
    });
    return NextResponse.json({ expense: rows[0] }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not save expense. Check the supplied details." }, { status: 400 });
  }
}
