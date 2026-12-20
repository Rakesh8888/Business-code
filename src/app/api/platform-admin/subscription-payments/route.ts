import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const plans = {
  basic: { purchases: false, expenses: false, reports: true, dues: true, staff: false, online_orders: false },
  standard: { purchases: true, expenses: true, reports: true, dues: true, staff: true, online_orders: false },
  premium: { purchases: true, expenses: true, reports: true, dues: true, staff: true, online_orders: true },
} as const;

export async function GET() {
  const { response } = await requireSession({ platformAdmin: true });
  if (response) return response;
  const payments = await db()`
    SELECT p.id, p.tenant_id AS "tenantId", t.name AS "businessName",
      p.plan_key AS "planKey", p.amount, p.currency,
      p.payment_method AS "paymentMethod", p.reference_no AS "referenceNo",
      p.status, p.admin_note AS "adminNote", p.created_at AS "createdAt"
    FROM tenant_subscription_payments p
    JOIN tenants t ON t.id=p.tenant_id
    ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.created_at DESC
    LIMIT 300
  `;
  return NextResponse.json({ payments }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ platformAdmin: true });
  if (response) return response;
  try {
    const body = await request.json();
    const paymentId = String(body.paymentId || "");
    const status = String(body.status || "");
    const adminNote = String(body.adminNote || "").trim().slice(0, 500) || null;
    if (!uuid.test(paymentId) || !["verified", "rejected"].includes(status)) {
      return NextResponse.json({ error: "Invalid payment review request." }, { status: 400 });
    }
    const result = await db().begin(async tx => {
      const rows = await tx`SELECT id, tenant_id, plan_key, amount, reference_no, status
        FROM tenant_subscription_payments WHERE id=${paymentId} FOR UPDATE`;
      const payment = rows[0];
      if (!payment) return { kind: "missing" as const };
      if (payment.status !== "pending") return { kind: "reviewed" as const };
      const tenantId = String(payment.tenant_id);
      if (status === "rejected") {
        await tx`UPDATE tenant_subscription_payments SET status='rejected', verified_by=${session!.userId}, verified_at=now(), admin_note=${adminNote} WHERE id=${paymentId}`;
        await tx`INSERT INTO tenant_subscription_events (tenant_id, actor_user_id, event_type, after_data)
          VALUES (${tenantId}, ${session!.userId}, 'payment_rejected',
          jsonb_build_object('paymentId', ${paymentId}, 'referenceNo', ${String(payment.reference_no)}, 'note', ${adminNote}))`;
        return { kind: "success" as const, status: "rejected" };
      }
      const planKey = String(payment.plan_key) as keyof typeof plans;
      await tx`UPDATE tenant_subscription_payments SET status='verified', verified_by=${session!.userId}, verified_at=now(), admin_note=${adminNote} WHERE id=${paymentId}`;
      await tx`
        INSERT INTO tenant_subscriptions (tenant_id, plan_key, status, starts_at, expires_at, feature_entitlements, updated_by, updated_at)
        VALUES (${tenantId}, ${planKey}, 'active', now(), now() + interval '1 month', ${JSON.stringify(plans[planKey])}::jsonb, ${session!.userId}, now())
        ON CONFLICT (tenant_id) DO UPDATE SET
          plan_key=EXCLUDED.plan_key, status='active', starts_at=now(),
          expires_at=CASE WHEN tenant_subscriptions.expires_at > now()
            THEN tenant_subscriptions.expires_at + interval '1 month'
            ELSE now() + interval '1 month' END,
          feature_entitlements=CASE WHEN tenant_subscriptions.plan_key = EXCLUDED.plan_key THEN tenant_subscriptions.feature_entitlements ELSE EXCLUDED.feature_entitlements END,
          updated_by=EXCLUDED.updated_by, updated_at=now()
      `;
      await tx`INSERT INTO tenant_subscription_events (tenant_id, actor_user_id, event_type, after_data)
        VALUES (${tenantId}, ${session!.userId}, 'payment_verified',
        jsonb_build_object('paymentId', ${paymentId}, 'planKey', ${planKey}, 'amount', ${payment.amount}, 'referenceNo', ${String(payment.reference_no)}))`;
      return { kind: "success" as const, status: "verified", planKey };
    });
    if (result.kind === "missing") return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
    if (result.kind === "reviewed") return NextResponse.json({ error: "This payment has already been reviewed." }, { status: 409 });
    return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not review payment. Verify the reference against the company bank statement and check migration 018." }, { status: 400 });
  }
}
