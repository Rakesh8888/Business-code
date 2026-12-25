import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const OPTIONAL_FEATURES = {
  purchases: { label: "Purchases & Supplier Management", description: "Purchase entries, supplier records and stock receiving." },
  expenses: { label: "Expense Management", description: "Record and review business expenses." },
  reports: { label: "Reports & Analytics", description: "Sales summaries, top products and low-stock reports." },
  dues: { label: "Customer Dues & Payments", description: "Outstanding balances and payment collection history." },
  staff: { label: "Staff Management", description: "Create staff accounts and manage staff access." },
  online_orders: { label: "Online Orders", description: "Orders from marketplaces and local delivery apps. Optional for shops that sell online." },
  trace360: { label: "ERP Trace360 · Multi-Branch Control", description: "Branch and employee invoice provenance, verification, incident tickets and centralized audit monitoring. Pro/Enterprise entitlement required." },
  loyalty: { label: "Digital Loyalty Stamp Cards", description: "Ten-stamp customer loyalty cards. Owner/Admin controls the module and qualifying bill value." },
} as const;

export type OptionalFeatureKey = keyof typeof OPTIONAL_FEATURES;

export async function featurePlanEntitled(tenantId: string, key: OptionalFeatureKey) {
  const rows = await db()`SELECT status, expires_at, feature_entitlements FROM tenant_subscriptions WHERE tenant_id=${tenantId} LIMIT 1`
    .catch((error: unknown) => {
      // Existing shops remain operational until migration 018 is applied.
      if ((error as { code?: string })?.code === "42P01") return [];
      throw error;
    });
  if (!rows.length) return true;
  const subscription = rows[0];
  const expiresAt = subscription.expires_at ? new Date(String(subscription.expires_at)).getTime() : null;
  const notExpired = expiresAt !== null && Number.isFinite(expiresAt) && expiresAt > Date.now();
  const inGoodStanding = subscription.status === "active"
    ? expiresAt === null || notExpired
    : subscription.status === "trial" && notExpired;
  return inGoodStanding && subscription.feature_entitlements?.[key] === true;
}

export async function featureEnabled(tenantId: string, key: OptionalFeatureKey) {
  const [planAllowed, flagRows] = await Promise.all([
    featurePlanEntitled(tenantId, key),
    db()`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${tenantId} AND feature_key=${key} LIMIT 1`,
  ]);
  if (!planAllowed) return false;
  return flagRows.length ? flagRows[0].enabled === true : key !== "online_orders" && key !== "loyalty";
}

export async function requireFeature(tenantId: string, key: OptionalFeatureKey) {
  if (await featureEnabled(tenantId, key)) return null;
  return NextResponse.json({
    error: "This module is not included in the active subscription or is turned off by your business administrator.",
    code: "FEATURE_DISABLED",
    feature: key,
  }, { status: 403 });
}
