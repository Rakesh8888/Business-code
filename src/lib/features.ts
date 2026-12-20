import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const OPTIONAL_FEATURES = {
  purchases: { label: "Purchases & Supplier Management", description: "Purchase entries, supplier records and stock receiving." },
  expenses: { label: "Expense Management", description: "Record and review business expenses." },
  reports: { label: "Reports & Analytics", description: "Sales summaries, top products and low-stock reports." },
  dues: { label: "Customer Dues & Payments", description: "Outstanding balances and payment collection history." },
  staff: { label: "Staff Management", description: "Create staff accounts and manage staff access." },
  online_orders: { label: "Online Orders", description: "Manage orders received from online marketplaces and local delivery apps." },
  restaurant: { label: "Restaurant POS", description: "Restaurant tables, reservations, kitchen and restaurant orders." },
} as const;

export type OptionalFeatureKey = keyof typeof OPTIONAL_FEATURES;

export async function featureEnabled(tenantId: string, key: OptionalFeatureKey) {
  const rows = await db()`SELECT enabled FROM tenant_feature_flags WHERE tenant_id=${tenantId} AND feature_key=${key} LIMIT 1`;
  return rows.length ? rows[0].enabled === true : key !== "restaurant" && key !== "online_orders";
}

export async function requireFeature(tenantId: string, key: OptionalFeatureKey) {
  if (await featureEnabled(tenantId, key)) return null;
  return NextResponse.json({
    error: "This module is currently turned off by your business administrator.",
    code: "FEATURE_DISABLED",
    feature: key,
  }, { status: 403 });
}
