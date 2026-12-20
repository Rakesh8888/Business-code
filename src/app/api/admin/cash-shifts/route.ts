import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, isValidDateOnly } from "@/lib/http";

export const runtime = "nodejs";
const DATE_RE = /^\\d{4}-\\d{2}-\\d{2}$/;

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  const params = request.nextUrl.searchParams;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const from = params.get("from") || today;
  const to = params.get("to") || from;
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || !isValidDateOnly(from) || !isValidDateOnly(to) || from > to) {
    return NextResponse.json({ error: "Choose a valid cash-shift date range." }, { status: 400 });
  }
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (!Number.isInteger(days) || days > 365) {
    return NextResponse.json({ error: "Date range cannot exceed 366 days." }, { status: 400 });
  }

  const shifts = await db().unsafe(
    `SELECT s.id, u.full_name AS "staffName", u.email AS "staffEmail", u.role,
            s.opening_cash AS "openingCash", s.opened_at AS "openedAt",
            s.closed_at AS "closedAt", s.cash_received AS "cashReceived",
            s.cash_refunded AS "cashRefunded", s.expected_cash AS "expectedCash",
            s.counted_cash AS "countedCash", s.variance, s.close_note AS "closeNote",
            s.status
     FROM cashier_shifts s
     JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1
       AND s.opened_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')
       AND s.opened_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
     ORDER BY s.opened_at DESC
     LIMIT 500`,
    [session!.tenantId, from, to]
  );

  return NextResponse.json({ from, to, timezone: "Asia/Kolkata", shifts }, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}
