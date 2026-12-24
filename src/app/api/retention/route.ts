import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin, isValidDateOnly } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
const managers = ["owner", "admin"];
const holdableRecordTypes = new Set(["sales","sale_items","purchases","purchase_items","sale_payments","sale_refunds","expenses"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validText(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
}

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  const tenantId = session!.tenantId;
  const recordType = String(request.nextUrl.searchParams.get("recordType") || "");
  const search = String(request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  if (recordType) {
    if (!holdableRecordTypes.has(recordType)) return NextResponse.json({ error: "Unsupported record type." }, { status: 400 });
    if (search.length < 2) return NextResponse.json({ records: [] });
    const pattern = "%" + search + "%";
    let records: any = [];
    switch (recordType) {
      case "sales":
        records = await db`SELECT id, invoice_no AS label, grand_total AS amount, created_at AS record_date
          FROM sales WHERE tenant_id=${tenantId} AND invoice_no ILIKE ${pattern}
          ORDER BY created_at DESC LIMIT 30`;
        break;
      case "purchases":
        records = await db`SELECT id, COALESCE(reference_no, id::text) AS label, total AS amount, created_at AS record_date
          FROM purchases WHERE tenant_id=${tenantId} AND (COALESCE(reference_no,'') ILIKE ${pattern} OR id::text ILIKE ${pattern})
          ORDER BY created_at DESC LIMIT 30`;
        break;
      case "expenses":
        records = await db`SELECT id, category AS label, amount, spent_on AS record_date
          FROM expenses WHERE tenant_id=${tenantId} AND (category ILIKE ${pattern} OR COALESCE(note,'') ILIKE ${pattern})
          ORDER BY spent_on DESC LIMIT 30`;
        break;
      case "sale_items":
        records = await db`SELECT i.id, i.product_name || ' · ' || s.invoice_no AS label, i.line_total AS amount, s.created_at AS record_date
          FROM sale_items i JOIN sales s ON s.id=i.sale_id AND s.tenant_id=i.tenant_id
          WHERE i.tenant_id=${tenantId} AND (i.product_name ILIKE ${pattern} OR s.invoice_no ILIKE ${pattern})
          ORDER BY s.created_at DESC LIMIT 30`;
        break;
      case "purchase_items":
        records = await db`SELECT i.id, COALESCE(p.reference_no,'Purchase') || ' · ' || pr.name AS label, i.quantity*i.unit_cost AS amount, p.created_at AS record_date
          FROM purchase_items i JOIN purchases p ON p.id=i.purchase_id AND p.tenant_id=i.tenant_id
          JOIN products pr ON pr.id=i.product_id AND pr.tenant_id=i.tenant_id
          WHERE i.tenant_id=${tenantId} AND (pr.name ILIKE ${pattern} OR COALESCE(p.reference_no,'') ILIKE ${pattern})
          ORDER BY p.created_at DESC LIMIT 30`;
        break;
      case "sale_payments":
        records = await db`SELECT p.id, s.invoice_no || ' · ' || p.payment_method AS label, p.amount, p.received_at AS record_date
          FROM sale_payments p JOIN sales s ON s.id=p.sale_id AND s.tenant_id=p.tenant_id
          WHERE p.tenant_id=${tenantId} AND (s.invoice_no ILIKE ${pattern} OR p.reference_no ILIKE ${pattern})
          ORDER BY p.received_at DESC LIMIT 30`;
        break;
      case "sale_refunds":
        records = await db`SELECT r.id, s.invoice_no || ' · refund' AS label, r.amount, r.created_at AS record_date
          FROM sale_refunds r JOIN sales s ON s.id=r.sale_id AND s.tenant_id=r.tenant_id
          WHERE r.tenant_id=${tenantId} AND (s.invoice_no ILIKE ${pattern} OR COALESCE(r.reference_no,'') ILIKE ${pattern})
          ORDER BY r.created_at DESC LIMIT 30`;
        break;
    }
    return NextResponse.json({ records }, { headers: { "Cache-Control": "no-store" } });
  }
  const [holds, costs, totals, caReviews] = await Promise.all([
    db`SELECT h.id,h.case_reference,h.authority,h.description,h.status,h.annual_return_due_date,h.ordinary_deadline,
      h.final_disposal_date,h.extended_deadline,h.started_at,h.released_at,
      count(r.id)::int AS scoped_record_count
      FROM legal_holds h LEFT JOIN legal_hold_records r
        ON r.hold_id=h.id AND r.tenant_id=h.tenant_id
      WHERE h.tenant_id=${tenantId}
      GROUP BY h.id ORDER BY h.created_at DESC LIMIT 100`,
    db`SELECT c.id,c.hold_id,c.period_start,c.period_end,c.storage_tier,c.provider,
      c.bytes_stored,c.amount,c.currency,c.cost_basis,c.invoice_reference,c.notes,c.created_at,
      h.case_reference
      FROM storage_cost_entries c LEFT JOIN legal_holds h
        ON h.id=c.hold_id AND h.tenant_id=c.tenant_id
      WHERE c.tenant_id=${tenantId}
      ORDER BY c.period_start DESC,c.created_at DESC LIMIT 250`,
    db`SELECT CASE WHEN hold_id IS NULL THEN 'general' ELSE 'legal_hold' END AS cost_scope,
      cost_basis,currency,COALESCE(sum(amount),0)::numeric(14,2) AS total
      FROM storage_cost_entries WHERE tenant_id=${tenantId}
      GROUP BY CASE WHEN hold_id IS NULL THEN 'general' ELSE 'legal_hold' END,cost_basis,currency
      ORDER BY cost_scope,cost_basis,currency
    ,
    db`SELECT r.id,r.hold_id,h.case_reference,r.ca_name,r.ca_registration_number,
      r.review_status,r.review_notes,r.reviewed_at,u.email AS recorded_by_email
      FROM retention_ca_reviews r
      JOIN legal_holds h ON h.id=r.hold_id AND h.tenant_id=r.tenant_id
      JOIN users u ON u.id=r.recorded_by AND u.tenant_id=r.tenant_id
      WHERE r.tenant_id=${tenantId}
      ORDER BY r.reviewed_at DESC LIMIT 300``
  ]);
  return NextResponse.json({ holds, costs, totals, caReviews }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  try {
    const body = await request.json();
    if (body.type === "hold") {
      const caseReference = String(body.caseReference || "").trim();
      const authority = String(body.authority || "").trim();
      const description = String(body.description || "").trim();
      const annualReturnDueDate = String(body.annualReturnDueDate || "");
      const records = body.records;
      if (!validText(caseReference, 120) || !validText(authority, 160) ||
          !validText(description, 1000) || !isValidDateOnly(annualReturnDueDate) ||
          !Array.isArray(records) || records.length < 1 || records.length > 500) {
        return NextResponse.json({ error: "Enter the case details, valid annual-return due date and 1–500 scoped records." }, { status: 400 });
      }
      const normalized = records.map((item: any) => ({
        recordType: String(item?.recordType || "").trim(),
        recordId: String(item?.recordId || "").trim(),
        category: String(item?.category || "").trim()
      }));
      if (normalized.some((r: any) => !holdableRecordTypes.has(r.recordType) || !uuidPattern.test(r.recordId) || !validText(r.category, 100))) {
        return NextResponse.json({ error: "Use a supported GST table name, exact record UUID and category for every scoped record." }, { status: 400 });
      }
      const unique = new Map<string, { recordType: string; recordId: string; category: string }>();
      for (const record of normalized) unique.set(record.recordType + ":" + record.recordId, record);
      const hold = await db().begin(async tx => {
        const created = await tx`INSERT INTO legal_holds
          (tenant_id,case_reference,authority,description,annual_return_due_date,ordinary_deadline,created_by)
          VALUES (${session!.tenantId},${caseReference},${authority},${description},${annualReturnDueDate}::date,(${annualReturnDueDate}::date + interval '72 months')::date,${session!.userId})
          RETURNING id,case_reference,status,annual_return_due_date,ordinary_deadline`;
        for (const record of unique.values()) {
          let found: any[] = [];
          switch (record.recordType) {
            case "sales": found = await tx`SELECT id FROM sales WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
            case "sale_items": found = await tx`SELECT id FROM sale_items WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
            case "purchases": found = await tx`SELECT id FROM purchases WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
            case "purchase_items": found = await tx`SELECT id FROM purchase_items WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
            case "sale_payments": found = await tx`SELECT id FROM sale_payments WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
            case "sale_refunds": found = await tx`SELECT id FROM sale_refunds WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
            case "expenses": found = await tx`SELECT id FROM expenses WHERE id=${record.recordId}::uuid AND tenant_id=${session!.tenantId} LIMIT 1`; break;
          }
          if (!found.length) throw new Error("A scoped record was not found in this business. No legal hold was created.");
          await tx`INSERT INTO legal_hold_records(tenant_id,hold_id,record_type,record_id,record_category)
            VALUES (${session!.tenantId},${created[0].id},${record.recordType},${record.recordId},${record.category})
            ON CONFLICT DO NOTHING`;
        }
        await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
          action: "retention.legal_hold.created", entityType: "legal_hold", entityId: String(created[0].id),
          summary: "Created legal hold for " + caseReference,
          afterData: { ...created[0], scopedRecordCount: unique.size } });
        return created[0];
      });
      return NextResponse.json({ hold, scopedRecordCount: unique.size }, { status: 201 });
    }

    if (body.type === "cost") {
      const periodStart = String(body.periodStart || "");
      const periodEnd = String(body.periodEnd || "");
      const tier = String(body.storageTier || "");
      const provider = String(body.provider || "").trim();
      const amount = Number(body.amount);
      const bytes = Number(body.bytesStored || 0);
      const currency = String(body.currency || "INR").toUpperCase();
      const basis = String(body.costBasis || "");
      const holdId = body.holdId ? String(body.holdId) : null;
      if (!isValidDateOnly(periodStart) || !isValidDateOnly(periodEnd) || periodEnd < periodStart ||
          !["hot","cool","archive","backup","other"].includes(tier) || !validText(provider, 120) ||
          !Number.isFinite(amount) || amount < 0 || amount > 1000000000 ||
          !Number.isSafeInteger(bytes) || bytes < 0 || !/^[A-Z]{3}$/.test(currency) ||
          !["actual_invoice","allocated","estimate"].includes(basis)) {
        return NextResponse.json({ error: "Enter valid storage cost period, tier, provider, amount, currency and cost basis." }, { status: 400 });
      }
      const result = await db().begin(async tx => {
        if (holdId) {
          const exists = await tx`SELECT id FROM legal_holds WHERE id=${holdId} AND tenant_id=${session!.tenantId}`;
          if (!exists.length) throw new Error("Selected legal hold was not found for this business.");
        }
        const rows = await tx`INSERT INTO storage_cost_entries
          (tenant_id,hold_id,period_start,period_end,storage_tier,provider,bytes_stored,amount,currency,cost_basis,invoice_reference,notes,created_by)
          VALUES (${session!.tenantId},${holdId},${periodStart}::date,${periodEnd}::date,${tier},${provider},${bytes},${amount},${currency},${basis},
            ${body.invoiceReference ? String(body.invoiceReference).slice(0,160) : null},
            ${body.notes ? String(body.notes).slice(0,1000) : null},${session!.userId})
          RETURNING id,hold_id,period_start,period_end,storage_tier,provider,bytes_stored,amount,currency,cost_basis`;
        await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
          action: "retention.storage_cost.recorded", entityType: "storage_cost", entityId: String(rows[0].id),
          summary: "Recorded storage cost " + amount + " " + currency, afterData: rows[0] });
        return rows[0];
      });
      return NextResponse.json({ cost: result }, { status: 201 });
    }
    if (body.type === "ca_review") {
      const holdId = String(body.holdId || "");
      const caName = String(body.caName || "").trim();
      const registration = String(body.caRegistrationNumber || "").trim().toUpperCase();
      const reviewStatus = String(body.reviewStatus || "");
      const notes = String(body.reviewNotes || "").trim();
      if (!uuidPattern.test(holdId) || !validText(caName,160) ||
          !/^[A-Z0-9][A-Z0-9/ -]{1,39}$/.test(registration) ||
          !["approved","changes_requested","rejected"].includes(reviewStatus) ||
          !validText(notes,2000)) {
        return NextResponse.json({ error: "Enter valid CA identity, review decision and notes." }, { status: 400 });
      }
      const review = await db().begin(async tx => {
        const holdRows = await tx`SELECT id,case_reference,status FROM legal_holds
          WHERE id=${holdId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
        if (!holdRows.length) throw new Error("Legal hold not found for this business.");
        if (holdRows[0].status === "released") throw new Error("A released legal hold cannot receive a new sign-off.");
        const rows = await tx`INSERT INTO retention_ca_reviews
          (tenant_id,hold_id,ca_name,ca_registration_number,review_status,review_notes,recorded_by)
          VALUES (${session!.tenantId},${holdId},${caName},${registration},${reviewStatus},${notes},${session!.userId})
          RETURNING id,hold_id,ca_name,ca_registration_number,review_status,review_notes,reviewed_at`;
        await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
          action: "retention.ca_review.recorded", entityType: "legal_hold", entityId: holdId,
          summary: "Recorded CA review for " + String(holdRows[0].case_reference),
          afterData: rows[0] });
        return rows[0];
      });
      return NextResponse.json({ review }, { status: 201 });
    }
    return NextResponse.json({ error: "Choose a valid record type." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save retention record." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: managers });
  if (response) return response;
  try {
    const body = await request.json();
    const holdId = String(body.holdId || "");
    if (!/^[0-9a-f-]{36}$/i.test(holdId)) {
      return NextResponse.json({ error: "Select a valid legal hold." }, { status: 400 });
    }
    if (body.action === "final_disposal") {
      const finalDate = String(body.finalDisposalDate || "");
      if (!isValidDateOnly(finalDate)) return NextResponse.json({ error: "Enter a valid final-disposal date." }, { status: 400 });
      const futureDate: any = await db`SELECT ${finalDate}::date > (now() AT TIME ZONE 'Asia/Kolkata')::date AS is_future`;
      if (futureDate[0]?.is_future === true) {
        return NextResponse.json({ error: "The final-disposal date cannot be in the future." }, { status: 400 });
      }
      const rows = await db().begin(async tx => {
        const current = await tx`SELECT * FROM legal_holds WHERE id=${holdId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
        if (!current.length) throw new Error("Legal hold not found.");
        if (current[0].status === "released") throw new Error("A released hold cannot be changed.");
        const updated = await tx`UPDATE legal_holds SET final_disposal_date=${finalDate}::date,
          extended_deadline=GREATEST(ordinary_deadline,${finalDate}::date + interval '1 year')::date,
          status='pending_review',updated_at=now()
          WHERE id=${holdId} AND tenant_id=${session!.tenantId}
          RETURNING id,case_reference,status,ordinary_deadline,final_disposal_date,extended_deadline`;
        await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
          action: "retention.final_disposal.recorded", entityType: "legal_hold", entityId: holdId,
          summary: "Recorded final disposal date for " + String(current[0].case_reference), beforeData: current[0], afterData: updated[0] });
        return updated[0];
      });
      return NextResponse.json({ hold: rows });
    }
    if (body.action === "release") {
      const confirmation = body.confirmNoOtherHolds === true;
      const reason = String(body.reason || "").trim();
      if (!confirmation || !validText(reason, 500)) {
        return NextResponse.json({ error: "Confirm no other retention rule or legal hold applies, and enter an approval reason." }, { status: 400 });
      }
      const rows = await db().begin(async tx => {
        const current = await tx`SELECT * FROM legal_holds WHERE id=${holdId} AND tenant_id=${session!.tenantId} FOR UPDATE`;
        if (!current.length) throw new Error("Legal hold not found.");
        if (current[0].status === "released") throw new Error("This hold is already released.");
        if (!current[0].final_disposal_date || !current[0].extended_deadline) throw new Error("Record the case final-disposal date first.");
        const deadlineCheck = await tx`SELECT ${current[0].extended_deadline}::date <= (now() AT TIME ZONE 'Asia/Kolkata')::date AS passed`;
        if (deadlineCheck[0]?.passed !== true) throw new Error("The calculated retention deadline has not passed yet.");
        const overlapping = await tx`SELECT count(*)::int AS total FROM legal_hold_records own JOIN legal_hold_records other ON other.tenant_id=own.tenant_id AND other.record_type=own.record_type AND other.record_id=own.record_id JOIN legal_holds other_hold ON other_hold.id=other.hold_id AND other_hold.tenant_id=other.tenant_id WHERE own.tenant_id=${session!.tenantId} AND own.hold_id=${holdId} AND other.hold_id<>${holdId} AND other_hold.status<>'released'`;
        if (Number(overlapping[0]?.total || 0) > 0) throw new Error("One or more scoped records are still covered by another active legal hold.");
        const updated = await tx`UPDATE legal_holds SET status='released',released_at=now(),released_by=${session!.userId},updated_at=now()
          WHERE id=${holdId} AND tenant_id=${session!.tenantId}
          RETURNING id,case_reference,status,released_at`;
        await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
          action: "retention.legal_hold.released", entityType: "legal_hold", entityId: holdId,
          summary: "Released legal hold for " + String(current[0].case_reference),
          beforeData: current[0], afterData: { ...updated[0], reason, confirmNoOtherHolds: true } });
        return updated[0];
      });
      return NextResponse.json({ hold: rows });
    }
    return NextResponse.json({ error: "Choose a valid hold action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update legal hold." }, { status: 400 });
  }
}
