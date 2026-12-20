import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";
const plans = {
  basic: { purchases: false, expenses: false, reports: true, dues: true, staff: false, online_orders: false },
  standard: { purchases: true, expenses: true, reports: true, dues: true, staff: true, online_orders: false },
  premium: { purchases: true, expenses: true, reports: true, dues: true, staff: true, online_orders: true },
} as const;

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const payments = await db()`
    SELECT id, plan_key AS "planKey", amount, currency, payment_method AS "paymentMethod",
      reference_no AS "referenceNo", status, admin_note AS "adminNote", created_at AS "createdAt",
      verified_at AS "verifiedAt"
    FROM tenant_subscription_payments
    WHERE tenant_id=${session!.tenantId}
    ORDER BY created_at DESC LIMIT 50
  `;
  const subscription = await db()`
    SELECT plan_key AS "planKey", status, starts_at AS "startsAt", expires_at AS "expiresAt",
      feature_entitlements AS features
    FROM tenant_subscriptions WHERE tenant_id=${session!.tenantId} LIMIT 1
  `;
  return NextResponse.json({ payments, subscription: subscription[0] || null }, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const planKey = String(body.planKey || "");
    const amount = Number(body.amount);
    const paymentMethod = String(body.paymentMethod || "");
    const referenceNo = String(body.referenceNo || "").trim().toUpperCase();
    if (!Object.hasOwn(plans, planKey) || !Number.isFinite(amount) || amount <= 0 || amount > 10000000 || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-8 ||
      !["upi", "bank_transfer"].includes(paymentMethod) || !/^[A-Z0-9-]{6,80}$/.test(referenceNo)) {
      return NextResponse.json({ error: "Enter a valid plan, amount, payment method and bank/UPI reference number." }, { status: 400 });
    }
    const rows = await db().begin(async tx => {
      await tx`SELECT id FROM tenants WHERE id=${session!.tenantId} FOR UPDATE`;
      const pending = await tx`SELECT count(*)::int AS total FROM tenant_subscription_payments WHERE tenant_id=${session!.tenantId} AND status='pending'`;
      if (Number(pending[0]?.total || 0) >= 10) throw new Error("You already have 10 pending payment records. Contact platform support.");
      return tx`
        INSERT INTO tenant_subscription_payments (tenant_id, plan_key, amount, payment_method, reference_no, submitted_by)
        VALUES (${session!.tenantId}, ${planKey}, ${amount}, ${paymentMethod}, ${referenceNo}, ${session!.userId})
        RETURNING id, plan_key AS "planKey", amount, payment_method AS "paymentMethod",
          reference_no AS "referenceNo", status, created_at AS "createdAt"
      `;
    });
    return NextResponse.json({ success: true, payment: rows[0], message: "Payment record submitted for manual verification. Your plan will not activate until the credit is confirmed." }, {
      status: 201, headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch {
    return NextResponse.json({ error: "Could not submit payment. Check that the reference number has not already been used." }, { status: 409 });
  }
}
