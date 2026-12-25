import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";
import { featureEnabled } from "@/lib/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession();
  if (response) return response;
  if (!(await featureEnabled(session!.tenantId, "loyalty"))) {
    return NextResponse.json({ error: "Digital Loyalty Cards are turned off by the Owner/Admin." }, { status: 403 });
  }
  const customerId = String(request.nextUrl.searchParams.get("customerId") || "");
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) {
    return NextResponse.json({ error: "A valid customer ID is required." }, { status: 400 });
  }
  const customer = await db()`SELECT id,name FROM customers WHERE id=${customerId} AND tenant_id=${session!.tenantId} LIMIT 1`;
  if (!customer.length) return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  const [cards, settings, tiers] = await Promise.all([
    db()`SELECT id,card_number,stamp_count,stamps_required,status,completed_at,redeemed_at,created_at
      FROM loyalty_cards WHERE tenant_id=${session!.tenantId} AND customer_id=${customerId}
      ORDER BY card_number DESC LIMIT 20`,
    db()`SELECT stamps_required,reward_description FROM loyalty_program_settings
      WHERE tenant_id=${session!.tenantId} LIMIT 1`,
    db()`SELECT minimum_purchase_amount,stamps_awarded FROM loyalty_stamp_tiers
      WHERE tenant_id=${session!.tenantId} ORDER BY minimum_purchase_amount ASC`,
  ]);
  const active = cards.find(card => card.status === "active") ?? null;
  return NextResponse.json({
    customer: customer[0],
    settings: {
      stampsRequired: Number(settings[0]?.stamps_required ?? 10),
      tiers: tiers.length ? tiers.map(t => ({ minimumPurchaseAmount: Number(t.minimum_purchase_amount), stampsAwarded: Number(t.stamps_awarded) })) : [{ minimumPurchaseAmount: 1000, stampsAwarded: 1 }, { minimumPurchaseAmount: 10000, stampsAwarded: 2 }],
      rewardDescription: settings[0]?.reward_description ?? "",
    },
    activeCard: active,
    cards,
  }, { headers: { "Cache-Control": "no-store", Vary: "Cookie" } });
}
