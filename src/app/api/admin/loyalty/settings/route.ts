import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const rows = await db()`SELECT stamps_required, amount_per_stamp, reward_description, updated_at
    FROM loyalty_program_settings WHERE tenant_id=${session!.tenantId} LIMIT 1`;
  const row = rows[0];
  const flag = await db()`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${session!.tenantId} AND feature_key='loyalty' LIMIT 1`;
  return NextResponse.json({ settings: {
    stampsRequired: Number(row?.stamps_required ?? 10),
    amountPerStamp: Number(row?.amount_per_stamp ?? 1000),
    rewardDescription: row?.reward_description ?? "",
    moduleEnabled: flag[0]?.enabled === true,
  } }, { headers: { "Cache-Control": "no-store", Vary: "Cookie" } });
}
export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const stampsRequired = Number(body.stampsRequired);
    const amountPerStamp = Number(body.amountPerStamp);
    const rewardDescription = String(body.rewardDescription ?? "").trim();
    if (!Number.isInteger(stampsRequired) || stampsRequired < 2 || stampsRequired > 50)
      return NextResponse.json({ error: "Stamps per card must be a whole number from 2 to 50." }, { status: 400 });
    if (!Number.isFinite(amountPerStamp) || amountPerStamp <= 0 || amountPerStamp > 100000000)
      return NextResponse.json({ error: "Enter a purchase value per stamp greater than zero." }, { status: 400 });
    if (rewardDescription.length > 500)
      return NextResponse.json({ error: "Reward description must be 500 characters or fewer." }, { status: 400 });
    const rows = await db()`INSERT INTO loyalty_program_settings(tenant_id,stamps_required,amount_per_stamp,reward_description,updated_by,updated_at)
      VALUES(${session!.tenantId},${stampsRequired},${amountPerStamp},${rewardDescription || null},${session!.userId},now())
      ON CONFLICT(tenant_id) DO UPDATE SET stamps_required=EXCLUDED.stamps_required,
        amount_per_stamp=EXCLUDED.amount_per_stamp,reward_description=EXCLUDED.reward_description,
        updated_by=EXCLUDED.updated_by,updated_at=now()
      RETURNING stamps_required,amount_per_stamp,reward_description,updated_at`;
    return NextResponse.json({ success: true, settings: {
      stampsRequired: Number(rows[0].stamps_required),
      amountPerStamp: Number(rows[0].amount_per_stamp),
      rewardDescription: rows[0].reward_description ?? "",
      updatedAt: rows[0].updated_at,
    } }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not save loyalty settings. Apply migration 026 to the TEST database first." }, { status: 400 });
  }
}
