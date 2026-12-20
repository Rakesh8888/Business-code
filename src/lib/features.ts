import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const OPTIONAL_FEATURES = {
  purchases: { label: "Purchases & Supplier Management", description: "Purchase entries, supplier records and stock receiving." },
  expenses: { label: "Expense Management", description: "Record and review business expenses." },
  reports: { label: "Reports & Analytics", description: "Sales summaries, top products and low-stock reports." },
  dues: { label: "Customer Dues & Payments", description: "Outstanding balances and payment collection history." },
  staff: { label: "Staff Management", description: "Create staff accounts and manage staff access." },
  online_orders: { label: "Online Orders", description: "Orders from marketplaces and local delivery apps. Optional for shops that sell online." },
} as const;

export type OptionalFeatureKey = keyof typeof OPTIONAL_FEATURES;

export async function featureEnabled(tenantId: string, key: OptionalFeatureKey) {
  const subscriptionRowsPromise = db()`SELECT status, expires_at, feature_entitlements FROM tenant_subscriptions WHERE tenant_id=${tenantId} LIMIT 1`
    .catch(error => {
      // Keep pre-migration shops operational while migration 018 is being applied.
      // Any database error other than a missing table remains a hard failure.
      if ((error as { code?: string })?.code === "42P01") return [];
      throw error;
    });
  const [subscriptionRows, flagRows] = await Promise.all([
    subscriptionRowsPromise,
    db()`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${tenantId} AND feature_key=${key} LIMIT 1`,
  ]);

  // Existing shops without a centrally assigned subscription retain their current
  // module behavior. Once assigned, the platform entitlement is the hard ceiling.
  if (subscriptionRows.length) {
    const subscription = subscriptionRows[0];
    const inGoodStanding = ["trial", "active"].includes(String(subscription.status)) &&
      (!subscription.expires_at || new Date(String(subscription.expires_at)).getTime() > Date.now());
    if (!inGoodStanding || subscription.feature_entitlements?.[key] !== true) return false;
  }

  // Shop Owner/Admin may disable an entitled optional module, but cannot enable
  // a feature that the platform plan does not grant.
  return flagRows.length ? flagRows[0].enabled === true : key !== "online_orders";
}

export async function requireFeature(tenantId: string, key: OptionalFeatureKey) {
  if (await featureEnabled(tenantId, key)) return null;
  return NextResponse.json({
    error: "This module is currently turned off by your business administrator.",
    code: "FEATURE_DISABLED",
    feature: key,
  }, { status: 403 });
}
