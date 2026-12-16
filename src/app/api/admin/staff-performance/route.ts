import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/http";
import { db } from "@/lib/db";

export const runtime = "nodejs";

const DATE_RE = /^\\d{4}-\\d{2}-\\d{2}$/;

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  const params = request.nextUrl.searchParams;
  const from = params.get("from") || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const to = params.get("to") || from;
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) {
    return NextResponse.json({ error: "Choose a valid date range." }, { status: 400 });
  }
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (!Number.isInteger(days) || days > 365) {
    return NextResponse.json({ error: "Date range cannot exceed 366 days." }, { status: 400 });
  }

  const [staffSummary, dailyLogins] = await Promise.all([
    db().unsafe(
      `SELECT a.actor_user_id AS "staffId",
              COALESCE(MAX(u.full_name), 'Former / unavailable user') AS "staffName",
              COALESCE(MAX(u.email), '') AS "staffEmail",
              a.actor_role AS role,
              COUNT(*) FILTER (WHERE a.action = 'auth.login')::int AS "loginCount",
              COUNT(*) FILTER (WHERE a.action = 'auth.logout')::int AS "logoutCount",
              COUNT(*) FILTER (WHERE a.action = 'sale.created')::int AS "billsCreated",
              COALESCE(SUM(CASE WHEN a.action = 'sale.created'
                THEN COALESCE(NULLIF(a.after_data->>'grandTotal', '')::numeric, 0) ELSE 0 END), 0)::numeric(14,2) AS "salesTotal",
              COUNT(*) FILTER (WHERE a.action = 'sale.cancelled')::int AS "billsCancelled",
              MAX(a.created_at) AS "lastActivity"
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
       WHERE a.tenant_id = $1
         AND a.actor_role = 'cashier'
         AND a.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
         AND a.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
       GROUP BY a.actor_user_id, a.actor_role
       ORDER BY "salesTotal" DESC, "loginCount" DESC`,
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
    )
  ]);

  return NextResponse.json({ from, to, timezone: "Asia/Kolkata", staffSummary, dailyLogins }, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}
