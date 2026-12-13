import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/http";
import { db } from "@/lib/db";

export const runtime = "nodejs";

const allowedActions = new Set(["auth.login", "auth.logout", "sale.created", "payment.received", "sale.cancelled", "sale.refund_paid", "cash_shift.opened", "cash_shift.closed"]);
const allowedRoles = new Set(["owner", "admin", "manager", "cashier"]);

export async function GET(request: NextRequest) {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  const params = request.nextUrl.searchParams;
  const requestedLimit = Number(params.get("limit") || 100);
  const limit = Number.isFinite(requestedLimit) ? Math.min(200, Math.max(1, Math.floor(requestedLimit))) : 100;
  const requestedAction = params.get("action");
  const requestedRole = params.get("role");
  const action = requestedAction && allowedActions.has(requestedAction) ? requestedAction : null;
  const role = requestedRole && allowedRoles.has(requestedRole) ? requestedRole : null;

  const rows = await db().unsafe(
    `SELECT a.id, a.actor_user_id AS "actorUserId", u.full_name AS "actorName",
       u.email AS "actorEmail", a.actor_role AS "actorRole", a.action,
       a.entity_type AS "entityType", a.entity_id AS "entityId", a.summary,
       a.before_data AS "beforeData", a.after_data AS "afterData",
       a.user_agent AS "userAgent", a.created_at AS "createdAt"
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
     WHERE a.tenant_id = $1
       AND ($2::text IS NULL OR a.action = $2)
       AND ($3::text IS NULL OR a.actor_role = $3)
     ORDER BY a.created_at DESC LIMIT $4`,
    [session!.tenantId, action, role, limit]
  );
  return NextResponse.json({ events: rows }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
