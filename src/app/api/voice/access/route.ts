import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";
import { getServerEnv } from "@/lib/server-env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const MODULES = ["billing", "restaurant", "hotel", "retail", "crm", "erp"] as const;

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const rows = await db()`SELECT enabled, access_mode, monthly_session_limit, max_session_seconds, allowed_modules, expires_at, updated_at
    FROM tenant_voice_ai_access WHERE tenant_id=${session!.tenantId} LIMIT 1`;
  const subscription = await db()`SELECT status, expires_at, feature_entitlements FROM tenant_subscriptions WHERE tenant_id=${session!.tenantId} LIMIT 1`;
  const sub = subscription[0];
  const entitlements = sub?.feature_entitlements && typeof sub.feature_entitlements === "object" ? sub.feature_entitlements as Record<string, unknown> : {};
  return NextResponse.json({
    access: rows[0] || { enabled: false, access_mode: "disabled", monthly_session_limit: 0, max_session_seconds: 300, allowed_modules: ["billing"] },
    paidEntitled: sub?.status === "active" && (!sub.expires_at || new Date(String(sub.expires_at)).getTime() > Date.now()) && entitlements.voice_ai === true,
    modules: MODULES
  }, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const enabled = body.enabled;
    const mode = enabled ? String(body.accessMode || "") : "disabled";
    const modules: string[] = Array.isArray(body.allowedModules) ? [...new Set((body.allowedModules as unknown[]).map(String))] : [];
    const modulesSqlLiteral = "{" + modules.join(",") + "}";
    const monthlyLimit = Number(body.monthlySessionLimit);
    const maxSeconds = Number(body.maxSessionSeconds);
    if (typeof enabled !== "boolean" || !["disabled", "demo", "paid"].includes(mode) ||
        modules.length < 1 || modules.some(x => !MODULES.includes(x as typeof MODULES[number])) ||
        !Number.isInteger(monthlyLimit) || monthlyLimit < 0 || monthlyLimit > 100000 ||
        !Number.isInteger(maxSeconds) || maxSeconds < 30 || maxSeconds > 3600) {
      return NextResponse.json({ error: "Invalid Voice AI access settings." }, { status: 400 });
    }
    if (enabled && monthlyLimit < 1) return NextResponse.json({ error: "Set a monthly session limit before enabling Voice AI." }, { status: 400 });
    if (mode === "demo") {
      const testTenantIds = (getServerEnv("TEST_AUTH_TENANT_IDS") || "").split(",").map(x => x.trim()).filter(Boolean);
      if (!testTenantIds.includes(session!.tenantId)) return NextResponse.json({ error: "Demo access can only be granted to isolated test tenants." }, { status: 403 });
    }
    if (mode === "paid") {
      const rows = await db()`SELECT status, expires_at, feature_entitlements FROM tenant_subscriptions WHERE tenant_id=${session!.tenantId} LIMIT 1`;
      const sub = rows[0];
      const entitlements = sub?.feature_entitlements && typeof sub.feature_entitlements === "object" ? sub.feature_entitlements as Record<string, unknown> : {};
      if (!sub || sub.status !== "active" || (sub.expires_at && new Date(String(sub.expires_at)).getTime() <= Date.now()) || entitlements.voice_ai !== true) {
        return NextResponse.json({ error: "An active subscription with Voice AI entitlement is required." }, { status: 403 });
      }
    }
    await db().begin(async tx => {
      const previous = await tx`SELECT enabled, access_mode, allowed_modules FROM tenant_voice_ai_access WHERE tenant_id=${session!.tenantId} FOR UPDATE`;
      const nextMode = enabled ? mode : "disabled";
      await tx`INSERT INTO tenant_voice_ai_access(tenant_id,enabled,access_mode,monthly_session_limit,max_session_seconds,allowed_modules,updated_by,updated_at)
        VALUES(${session!.tenantId},${enabled},${nextMode},${monthlyLimit},${maxSeconds},${modulesSqlLiteral}::text[],${session!.userId},now())
        ON CONFLICT(tenant_id) DO UPDATE SET enabled=EXCLUDED.enabled,access_mode=EXCLUDED.access_mode,
          monthly_session_limit=EXCLUDED.monthly_session_limit,max_session_seconds=EXCLUDED.max_session_seconds,
          allowed_modules=EXCLUDED.allowed_modules,updated_by=EXCLUDED.updated_by,updated_at=now()`;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "voice_ai.access_updated", entityType: "voice_ai_access", entityId: session!.tenantId,
        summary: "Updated Voice AI module access and usage limits",
        beforeData: previous[0] || null, afterData: { enabled, accessMode: nextMode, allowedModules: modules, monthlySessionLimit: monthlyLimit, maxSessionSeconds: maxSeconds } });
    });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not update Voice AI settings. Confirm migration 028 is applied." }, { status: 400 });
  }
}
