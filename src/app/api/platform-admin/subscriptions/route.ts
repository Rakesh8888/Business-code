import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin, isValidDateOnly } from "@/lib/http";

export const runtime = "nodejs";
const plans = {
  basic: { purchases: false, expenses: false, reports: true, dues: true, staff: false, online_orders: false, voice_ai: false },
  standard: { purchases: true, expenses: true, reports: true, dues: true, staff: true, online_orders: false, voice_ai: false },
  premium: { purchases: true, expenses: true, reports: true, dues: true, staff: true, online_orders: true, voice_ai: true },
} as const;
type PlanKey = keyof typeof plans;
const featureKeys = Object.keys(plans.premium) as Array<keyof typeof plans.premium>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const { response } = await requireSession({ platformAdmin: true });
  if (response) return response;
  const subscriptions = await db()`
    SELECT t.id AS "tenantId", t.name AS "businessName", t.slug,
      s.plan_key AS "planKey", s.status, s.starts_at AS "startsAt",
      s.expires_at AS "expiresAt", s.feature_entitlements AS "features",
      s.updated_at AS "updatedAt"
    FROM tenants t LEFT JOIN tenant_subscriptions s ON s.tenant_id=t.id
    ORDER BY t.created_at DESC LIMIT 1000
  `;
  return NextResponse.json({ subscriptions, plans: Object.keys(plans) }, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ platformAdmin: true });
  if (response) return response;
  try {
    const body = await request.json();
    const tenantId = String(body.tenantId || "");
    const planKey = body.planKey == null ? null : String(body.planKey);
    const status = body.status == null ? null : String(body.status);
    const expiresOn = body.expiresOn == null || body.expiresOn === "" ? null : String(body.expiresOn);
    const featureKey = body.featureKey == null ? null : String(body.featureKey);
    const enabled = body.enabled;
    if (!uuid.test(tenantId)) return NextResponse.json({ error: "Invalid business ID." }, { status: 400 });
    if (planKey !== null && !Object.hasOwn(plans, planKey)) return NextResponse.json({ error: "Choose Basic, Standard or Premium." }, { status: 400 });
    if (status !== null && !["trial", "active", "past_due", "suspended", "expired"].includes(status)) return NextResponse.json({ error: "Invalid subscription status." }, { status: 400 });
    if (expiresOn !== null && !isValidDateOnly(expiresOn)) return NextResponse.json({ error: "Enter a valid expiry date." }, { status: 400 });
    if (featureKey !== null && (!featureKeys.includes(featureKey as keyof typeof plans.premium) || typeof enabled !== "boolean")) return NextResponse.json({ error: "Invalid feature entitlement change." }, { status: 400 });
    if (planKey === null && status === null && featureKey === null && expiresOn === null) return NextResponse.json({ error: "No subscription change was supplied." }, { status: 400 });

    const result = await db().begin(async tx => {
      const tenants = await tx`SELECT id FROM tenants WHERE id=${tenantId} FOR UPDATE`;
      if (!tenants.length) return null;
      const currentRows = await tx`SELECT plan_key, status, starts_at, expires_at, feature_entitlements FROM tenant_subscriptions WHERE tenant_id=${tenantId} FOR UPDATE`;
      const current = currentRows[0];
      const nextPlan = (planKey || current?.plan_key || "basic") as PlanKey;
      const nextStatus = status || current?.status || (expiresOn ? "trial" : "suspended");
      const nextFeatures: Record<string, boolean> = {
        ...(current?.feature_entitlements || (plans[nextPlan] as Record<string, boolean>)),
      };
      if (planKey !== null) Object.assign(nextFeatures, plans[nextPlan]);
      if (featureKey !== null) nextFeatures[featureKey] = enabled as boolean;
      const nextExpiry = expiresOn ? new Date(expiresOn + "T23:59:59.999Z") : (current?.expires_at ?? null);
      if (nextStatus === "trial" && !nextExpiry) throw new Error("Trial access must have an expiry date.");
      const before = current ? {
        planKey: current.plan_key, status: current.status, expiresAt: current.expires_at,
        features: current.feature_entitlements
      } : null;
      await tx`
        INSERT INTO tenant_subscriptions (tenant_id, plan_key, status, starts_at, expires_at, feature_entitlements, updated_by, updated_at)
        VALUES (${tenantId}, ${nextPlan}, ${nextStatus}, now(), ${nextExpiry}, ${JSON.stringify(nextFeatures)}::jsonb, ${session!.userId}, now())
        ON CONFLICT (tenant_id) DO UPDATE SET
          plan_key=EXCLUDED.plan_key, status=EXCLUDED.status, expires_at=EXCLUDED.expires_at,
          feature_entitlements=EXCLUDED.feature_entitlements, updated_by=EXCLUDED.updated_by, updated_at=now()
      `;
      await tx`
        INSERT INTO tenant_subscription_events (tenant_id, actor_user_id, event_type, before_data, after_data)
        VALUES (${tenantId}, ${session!.userId},
          ${featureKey !== null && planKey === null ? "entitlements_changed" : status !== null && planKey === null ? "status_changed" : "plan_assigned"},
          ${before ? JSON.stringify(before) : null}::jsonb,
          ${JSON.stringify({ planKey: nextPlan, status: nextStatus, expiresAt: nextExpiry, features: nextFeatures })}::jsonb)
      `;
      return { tenantId, planKey: nextPlan, status: nextStatus, expiresAt: nextExpiry, features: nextFeatures };
    });
    if (!result) return NextResponse.json({ error: "Business not found." }, { status: 404 });
    return NextResponse.json({ success: true, subscription: result }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not update subscription. Confirm migration 018 is applied to the TEST database." }, { status: 400 });
  }
}
