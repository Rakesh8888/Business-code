import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { OPTIONAL_FEATURES, featurePlanEntitled, type OptionalFeatureKey } from "@/lib/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
const keys = Object.keys(OPTIONAL_FEATURES) as OptionalFeatureKey[];

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const rows = (await db()`SELECT feature_key, enabled, updated_at FROM tenant_feature_flags WHERE tenant_id=${session!.tenantId}`) as Array<{ feature_key: string; enabled: boolean; updated_at: string }>;
  const saved = new Map<string, { feature_key: string; enabled: boolean; updated_at: string }>(rows.map(row => [row.feature_key, row] as const));
  const features = await Promise.all(keys.map(async key => {
    const planAllowed = await featurePlanEntitled(session!.tenantId, key);
    const localEnabled = saved.has(key) ? saved.get(key)!.enabled === true : key !== "online_orders" && key !== "loyalty";
    return {
      key,
      ...OPTIONAL_FEATURES[key],
      planAllowed,
      enabled: planAllowed && localEnabled,
      updatedAt: saved.get(key)?.updated_at ?? null,
    };
  }));
  return NextResponse.json({ features, protectedFeatures: ["billing", "products", "authentication", "security", "audit"] }, { headers: { "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate", "CDN-Cache-Control": "no-store", "Cloudflare-CDN-Cache-Control": "no-store", Vary: "Cookie" } });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const key = String(body.featureKey || "") as OptionalFeatureKey;
    const enabled = body.enabled;
    if (!keys.includes(key) || typeof enabled !== "boolean") {
      return NextResponse.json({ error: "Choose a valid optional module and ON/OFF value." }, { status: 400 });
    }
    if (enabled && !(await featurePlanEntitled(session!.tenantId, key))) {
      return NextResponse.json({ error: "This module is not included in the shop's active subscription. Contact the platform administrator." }, { status: 403 });
    }
    const result = await db().begin(async tx => {
      const previous = await tx`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${session!.tenantId} AND feature_key=${key} FOR UPDATE`;
      const oldEnabled = previous.length ? previous[0].enabled === true : key !== "online_orders" && key !== "loyalty";
      await tx`INSERT INTO tenant_feature_flags(tenant_id,feature_key,enabled,updated_by,updated_at)
        VALUES(${session!.tenantId},${key},${enabled},${session!.userId},now())
        ON CONFLICT(tenant_id,feature_key) DO UPDATE SET enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=now()`;
      if (oldEnabled !== enabled) {
        await tx`INSERT INTO tenant_feature_audit(tenant_id,feature_key,old_enabled,new_enabled,changed_by)
          VALUES(${session!.tenantId},${key},${oldEnabled},${enabled},${session!.userId})`;
      }
      return { oldEnabled, enabled };
    });
    return NextResponse.json({ success: true, featureKey: key, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not update module setting. Check that migration 009 has been applied to the TEST database." }, { status: 400 });
  }
}
