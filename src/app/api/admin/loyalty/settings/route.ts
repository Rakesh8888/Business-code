import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const rows = await db()`SELECT stamps_required, minimum_bill_amount, reward_description, updated_at
    FROM loyalty_program_settings WHERE tenant_id=${session!.tenantId} LIMIT 1`;
  const row = rows[0];
  return NextResponse.json({
    settings: {
      stampsRequired: Number(row?.stamps_required ?? 10),
      minimumBillAmount: Number(row?.minimum_bill_amount ?? 0),
      rewardDescription: row?.reward_description ?? "",
      moduleEnabled: (await db()`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${session!.tenantId} AND feature_key='loyalty' LIMIT 1`)[0]?.enabled === true,
    },
  }, { headers: { "Cache-Control": "no-store", Vary: "Cookie" } });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const stampsRequired = Number(body.stampsRequired);
    const minimumBillAmount = Number(body.minimumBillAmount);
    const rewardDescription = String(body.rewardDescription ?? "").trim();
    if (!Number.isInteger(stampsRequired) || stampsRequired < 2 || stampsRequired > 50) {
      return NextResponse.json({ error: "Stamps per card must be a whole number from 2 to 50." }, { status: 400 });
    }
    if (!Number.isFinite(minimumBillAmount) || minimumBillAmount < 0 || minimumBillAmount > 100000000) {
      return NextResponse.json({ error: "Enter a valid minimum bill amount." }, { status: 400 });
    }
    if (rewardDescription.length > 500) {
      return NextResponse.json({ error: "Reward description must be 500 characters or fewer." }, { status: 400 });
    }
    const rows = await db()`INSERT INTO loyalty_program_settings(tenant_id,stamps_required,minimum_bill_amount,reward_description,updated_by,updated_at)
      VALUES(${session!.tenantId},${stampsRequired},${minimumBillAmount},${rewardDescription || null},${session!.userId},now())
      ON CONFLICT(tenant_id) DO UPDATE SET stamps_required=EXCLUDED.stamps_required,
        minimum_bill_amount=EXCLUDED.minimum_bill_amount,reward_description=EXCLUDED.reward_description,
        updated_by=EXCLUDED.updated_by,updated_at=now()
      RETURNING stamps_required,minimum_bill_amount,reward_description,updated_at`;
    return NextResponse.json({ success: true, settings: {
      stampsRequired: Number(rows[0].stamps_required),
      minimumBillAmount: Number(rows[0].minimum_bill_amount),
      rewardDescription: rows[0].reward_description ?? "",
      updatedAt: rows[0].updated_at,
    } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not save loyalty settings. Apply migration 026 to the TEST database first." }, { status: 400 });
  }
}
