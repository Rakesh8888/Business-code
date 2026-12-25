import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
const DEFAULT_TIERS = [{ minimumPurchaseAmount: 1000, stampsAwarded: 1 }, { minimumPurchaseAmount: 10000, stampsAwarded: 2 }];

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const [rows, tiers, flag] = await Promise.all([
    db()`SELECT stamps_required, reward_description, updated_at FROM loyalty_program_settings WHERE tenant_id=${session!.tenantId} LIMIT 1`,
    db()`SELECT minimum_purchase_amount, stamps_awarded FROM loyalty_stamp_tiers WHERE tenant_id=${session!.tenantId} ORDER BY minimum_purchase_amount ASC`,
    db()`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${session!.tenantId} AND feature_key='loyalty' LIMIT 1`,
  ]);
  return NextResponse.json({ settings: {
    stampsRequired: Number(rows[0]?.stamps_required ?? 10),
    rewardDescription: rows[0]?.reward_description ?? "",
    tiers: tiers.length ? tiers.map(t => ({ minimumPurchaseAmount: Number(t.minimum_purchase_amount), stampsAwarded: Number(t.stamps_awarded) })) : DEFAULT_TIERS,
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
    const rewardDescription = String(body.rewardDescription ?? "").trim();
    const tiers = Array.isArray(body.tiers) ? body.tiers.map((t: any) => ({
      minimumPurchaseAmount: Number(t.minimumPurchaseAmount),
      stampsAwarded: Number(t.stampsAwarded),
    })) : [];
    if (!Number.isInteger(stampsRequired) || stampsRequired < 2 || stampsRequired > 50)
      return NextResponse.json({ error: "Stamps per card must be a whole number from 2 to 50." }, { status: 400 });
    if (!tiers.length || tiers.length > 20 || tiers.some((t: any) =>
      !Number.isFinite(t.minimumPurchaseAmount) || t.minimumPurchaseAmount <= 0 ||
      !Number.isInteger(t.stampsAwarded) || t.stampsAwarded < 1 || t.stampsAwarded > 50))
      return NextResponse.json({ error: "Add 1 to 20 valid purchase slabs. Each slab needs a minimum bill value and 1 to 50 stamps." }, { status: 400 });
    const sorted = [...tiers].sort((a: any, b: any) => a.minimumPurchaseAmount - b.minimumPurchaseAmount);
    if (sorted.some((t: any, i: number) => i > 0 && t.minimumPurchaseAmount === sorted[i - 1].minimumPurchaseAmount))
      return NextResponse.json({ error: "Each purchase slab must have a different minimum bill value." }, { status: 400 });
    if (rewardDescription.length > 500)
      return NextResponse.json({ error: "Reward description must be 500 characters or fewer." }, { status: 400 });
    await db().begin(async tx => {
      await tx`INSERT INTO loyalty_program_settings(tenant_id,stamps_required,legacy_amount_per_stamp,reward_description,updated_by,updated_at)
        VALUES(${session!.tenantId},${stampsRequired},1000,${rewardDescription || null},${session!.userId},now())
        ON CONFLICT(tenant_id) DO UPDATE SET stamps_required=EXCLUDED.stamps_required,
          reward_description=EXCLUDED.reward_description,updated_by=EXCLUDED.updated_by,updated_at=now()`;
      await tx`DELETE FROM loyalty_stamp_tiers WHERE tenant_id=${session!.tenantId}`;
      for (const tier of sorted) {
        await tx`INSERT INTO loyalty_stamp_tiers(tenant_id,minimum_purchase_amount,stamps_awarded)
          VALUES(${session!.tenantId},${tier.minimumPurchaseAmount},${tier.stampsAwarded})`;
      }
    });
    return NextResponse.json({ success: true, settings: { stampsRequired, tiers: sorted, rewardDescription } },
      { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not save loyalty settings. Apply migrations 026 and 027 to the TEST database first." }, { status: 400 });
  }
}
