import { NextRequest, NextResponse } from "next/server";
import { requireSession, isValidDateOnly } from "@/lib/http";
import { db } from "@/lib/db";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  const params = request.nextUrl.searchParams;
  const from = params.get("from") || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const to = params.get("to") || from;
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || !isValidDateOnly(from) || !isValidDateOnly(to) || from > to) {
    return NextResponse.json({ error: "Choose a valid date range." }, { status: 400 });
  }
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (!Number.isInteger(days) || days > 365) {
    return NextResponse.json({ error: "Date range cannot exceed 366 days." }, { status: 400 });
  }

  const [staffSummary, dailyLogins, productSales] = await Promise.all([
    db().unsafe(
      `WITH event_summary AS (
         SELECT a.tenant_id, a.actor_user_id,
                COUNT(*) FILTER (WHERE a.action = 'auth.login')::int AS "loginCount",
                COUNT(*) FILTER (WHERE a.action = 'auth.logout')::int AS "logoutCount",
                MAX(a.created_at) AS "lastActivity"
         FROM audit_logs a
         WHERE a.tenant_id = $1
           AND a.actor_role = 'cashier'
           AND a.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
           AND a.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
         GROUP BY a.tenant_id, a.actor_user_id
       ),
       sales_summary AS (
         SELECT s.tenant_id, s.created_by AS actor_user_id,
                COUNT(*) FILTER (WHERE s.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
                                  AND s.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))::int AS "billsCreated",
                COALESCE(SUM(s.grand_total) FILTER (
                  WHERE s.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
                    AND s.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
                    AND s.status IS DISTINCT FROM 'cancelled'
                ), 0)::numeric(14,2) AS "salesTotal",
                COUNT(*) FILTER (
                  WHERE s.status = 'cancelled'
                    AND s.cancelled_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
                    AND s.cancelled_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
                )::int AS "billsCancelled"
         FROM sales s
         WHERE s.tenant_id = $1 AND s.created_by IS NOT NULL
         GROUP BY s.tenant_id, s.created_by
       )
       SELECT u.id AS "staffId",
              COALESCE(u.full_name, 'Former / unavailable user') AS "staffName",
              COALESCE(u.email, '') AS "staffEmail",
              u.role,
              COALESCE(e."loginCount", 0)::int AS "loginCount",
              COALESCE(e."logoutCount", 0)::int AS "logoutCount",
              COALESCE(s."billsCreated", 0)::int AS "billsCreated",
              COALESCE(s."salesTotal", 0)::numeric(14,2) AS "salesTotal",
              COALESCE(s."billsCancelled", 0)::int AS "billsCancelled",
              e."lastActivity"
       FROM users u
       LEFT JOIN event_summary e ON e.actor_user_id = u.id AND e.tenant_id = u.tenant_id
       LEFT JOIN sales_summary s ON s.tenant_id = u.tenant_id AND s.actor_user_id = u.id
       WHERE u.tenant_id = $1 AND u.role = 'cashier'
       ORDER BY "salesTotal" DESC, "loginCount" DESC, "staffName" ASC`,
      [session!.tenantId, from, to]
    ),
    db().unsafe(
      `SELECT to_char(a.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS date,
              a.actor_user_id AS "staffId",
              COALESCE(MAX(u.full_name), 'Former / unavailable user') AS "staffName",
              COALESCE(MAX(u.email), '') AS "staffEmail",
              COUNT(*)::int AS "loginCount"
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
       WHERE a.tenant_id = $1
         AND a.actor_role = 'cashier'
         AND a.action = 'auth.login'
         AND a.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
         AND a.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
       GROUP BY date, a.actor_user_id
       ORDER BY date DESC, "staffName" ASC`,
      [session!.tenantId, from, to]
    ),
    db().unsafe(
      `SELECT s.created_by AS "staffId",
              COALESCE(u.full_name, 'Former / unavailable user') AS "staffName",
              COALESCE(u.email, '') AS "staffEmail",
              si.product_name AS "productName",
              COALESCE(SUM(si.quantity), 0)::numeric(14,3) AS quantity,
              COALESCE(SUM(si.line_total), 0)::numeric(14,2) AS "salesTotal",
              COUNT(DISTINCT s.id)::int AS bills
       FROM sales s
       JOIN sale_items si ON si.sale_id = s.id AND si.tenant_id = s.tenant_id
       JOIN users u ON u.id = s.created_by AND u.tenant_id = s.tenant_id
       WHERE s.tenant_id = $1
         AND u.role = 'cashier'
         AND s.status = 'completed'
         AND s.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
         AND s.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
       GROUP BY s.created_by, u.full_name, u.email, si.product_name
       ORDER BY "staffName" ASC, "salesTotal" DESC, si.product_name ASC
       LIMIT 1000`,
      [session!.tenantId, from, to]
    )
  ]);

  const cancellationActivity = await db().unsafe(
    `SELECT s.id AS "saleId", s.invoice_no AS "invoiceNo",
            s.grand_total AS "grandTotal", s.cancellation_reason AS reason,
            s.cancelled_at AS "cancelledAt",
            canceller.id AS "cancelledById",
            COALESCE(canceller.full_name, 'Former / unavailable user') AS "cancelledByName",
            COALESCE(canceller.email, '') AS "cancelledByEmail",
            canceller.role AS "cancelledByRole",
            creator.id AS "createdById",
            COALESCE(creator.full_name, 'Former / unavailable user') AS "createdByName",
            COALESCE(creator.email, '') AS "createdByEmail"
     FROM sales s
     LEFT JOIN users canceller ON canceller.id = s.cancelled_by AND canceller.tenant_id = s.tenant_id
     LEFT JOIN users creator ON creator.id = s.created_by AND creator.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1 AND s.status = 'cancelled'
       AND s.cancelled_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
       AND s.cancelled_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
     ORDER BY s.cancelled_at DESC
     LIMIT 500`,
    [session!.tenantId, from, to]
  );

  return NextResponse.json({ from, to, timezone: "Asia/Kolkata", staffSummary, dailyLogins, productSales, cancellationActivity }, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}
