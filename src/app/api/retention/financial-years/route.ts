import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin, isValidDateOnly } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
const managers = ["owner", "admin"];
const validText = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;

export async function GET() {
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  const rows = await db`
    SELECT id, financial_year, start_date, end_date, annual_return_due_date,
      due_date_basis, due_date_reference, confirmed_by, notes, created_at, updated_at
    FROM gst_financial_years WHERE tenant_id=${session!.tenantId}
    ORDER BY start_date DESC
  `;
  return NextResponse.json({ financialYears: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  try {
    const body = await request.json();
    const startDate = String(body.startDate || "");
    const endDate = String(body.endDate || "");
    const dueDate = String(body.annualReturnDueDate || "");
    const basis = String(body.dueDateBasis || "");
    const reference = String(body.dueDateReference || "").trim();
    const confirmedBy = body.confirmedBy == null ? null : String(body.confirmedBy).trim();
    const notes = body.notes == null ? null : String(body.notes).trim().slice(0, 1000);
    if (![startDate,endDate,dueDate].every(isValidDateOnly)) throw new Error("Enter valid financial-year and annual-return due dates.");
    const start = new Date(startDate + "T00:00:00Z");
    const expectedEnd = new Date(Date.UTC(start.getUTCFullYear()+1,2,31)).toISOString().slice(0,10);
    if (start.getUTCMonth() !== 3 || start.getUTCDate() !== 1 || endDate !== expectedEnd) {
      throw new Error("GST financial year must run from 1 April to 31 March of the following year.");
    }
    if (dueDate <= endDate) throw new Error("Annual-return due date must be after the financial-year end.");
    if (!["official_notification","standard_due_date","ca_confirmed","other"].includes(basis)) throw new Error("Choose a valid due-date basis.");
    if (!validText(reference,500)) throw new Error("Enter the official notification, source or supporting reference for the due date.");
    if (basis === "ca_confirmed" && !validText(confirmedBy,160)) throw new Error("Enter the CA name for a CA-confirmed due date.");
    const y = start.getUTCFullYear();
    const label = y + "-" + String((y+1)%100).padStart(2,"0");
    const rows = await db().begin(async tx => {
      const created = await tx`
        INSERT INTO gst_financial_years(tenant_id,financial_year,start_date,end_date,annual_return_due_date,due_date_basis,due_date_reference,confirmed_by,notes,created_by)
        VALUES (${session!.tenantId},${label},${startDate}::date,${endDate}::date,${dueDate}::date,${basis},${reference},${confirmedBy},${notes},${session!.userId})
        RETURNING id,financial_year,start_date,end_date,annual_return_due_date,due_date_basis,due_date_reference,confirmed_by,notes
      `;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"retention.financial_year.created",entityType:"gst_financial_year",entityId:String(created[0].id),summary:"Added GST financial year "+label,afterData:created[0]});
      return created;
    });
    return NextResponse.json({ financialYear: rows[0] }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save GST financial year.";
    const conflict = /overlaps|duplicate key|unique constraint/i.test(message);
    return NextResponse.json({ error: conflict ? "This financial year overlaps or already exists." : message }, { status: conflict ? 409 : 400 });
  }
}
