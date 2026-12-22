import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

function validateTown(value: unknown) {
  const town = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!town || town.length > 80 || /[,\n\r]/.test(town) || !/[\p{L}]/u.test(town)) return null;
  return town;
}

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = await db().unsafe(
    "SELECT address FROM tenants WHERE id = $1 LIMIT 1",
    [session!.tenantId]
  );
  const city = typeof rows[0]?.address === "string" ? rows[0].address.trim() : "";
  return NextResponse.json({ city: city || null }, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  try {
    const body = await request.json();
    const town = validateTown(body.town);
    if (!town) return NextResponse.json({ error: "Enter a valid shop town or city name (up to 80 characters)." }, { status: 400 });
    const result = await db().begin(async tx => {
      const rows = await tx.unsafe("SELECT address FROM tenants WHERE id = $1 FOR UPDATE", [session!.tenantId]);
      if (!rows.length) return null;
      const previous = typeof rows[0].address === "string" ? rows[0].address.trim() : "";
      await tx.unsafe("UPDATE tenants SET address = $1 WHERE id = $2", [town, session!.tenantId]);
      await tx.unsafe("UPDATE branches SET town=$1,address=$1,updated_at=now() WHERE tenant_id=$2 AND branch_code='BR-001'", [town, session!.tenantId]);
      if (previous !== town) await writeAudit(tx, {
        tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "business.town.updated", entityType: "tenant", entityId: session!.tenantId,
        summary: "Updated registered shop town", beforeData: { town: previous }, afterData: { town },
        userAgent: request.headers.get("user-agent"),
      });
      return town;
    });
    if (result === null) return NextResponse.json({ error: "Shop registration was not found." }, { status: 404 });
    return NextResponse.json({ success: true, city: result }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not update the registered shop town." }, { status: 400 });
  }
}
