import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";
import { OPTIONAL_FEATURES, type OptionalFeatureKey } from "@/lib/features";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = (await db()`
    SELECT feature_key, enabled
    FROM tenant_feature_flags
    WHERE tenant_id = ${session!.tenantId}
  `) as Array<{ feature_key: string; enabled: boolean }>;
  const saved = new Map<string, boolean>(
    rows.map(row => [row.feature_key, row.enabled === true])
  );
  const features = (Object.keys(OPTIONAL_FEATURES) as OptionalFeatureKey[]).map(key => ({
    key,
    enabled: saved.has(key) ? saved.get(key)! : key !== "online_orders" && key !== "loyalty",
  }));
  return NextResponse.json({ features }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
