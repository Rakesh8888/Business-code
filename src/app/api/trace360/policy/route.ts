import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { requireFeature } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  const rows = await db()`SELECT max_discount_percent,updated_at FROM tenant_discount_policies WHERE tenant_id=${session!.tenantId} LIMIT 1`;
  return NextResponse.json({ maxDiscountPercent: Number(rows[0]?.max_discount_percent ?? 20), updatedAt: rows[0]?.updated_at ?? null });
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body = await request.json();
    const value = Number(body.maxDiscountPercent);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      return NextResponse.json({ error: "Discount limit must be between 0 and 100 percent." }, { status: 400 });
    }
    const result = await db().begin(async tx => {
      const before = await tx`SELECT max_discount_percent FROM tenant_discount_policies WHERE tenant_id=${session!.tenantId} FOR UPDATE`;
      const rows = await tx`INSERT INTO tenant_discount_policies(tenant_id,max_discount_percent,updated_by,updated_at)
        VALUES(${session!.tenantId},${value},${session!.userId},now())
        ON CONFLICT(tenant_id) DO UPDATE SET max_discount_percent=EXCLUDED.max_discount_percent,updated_by=EXCLUDED.updated_by,updated_at=now()
        RETURNING max_discount_percent,updated_at`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.discount_policy.updated",entityType:"discount_policy",entityId:session!.tenantId,summary:"Updated maximum staff discount to "+value+"%",beforeData:{maxDiscountPercent:before[0]?.max_discount_percent??20},afterData:rows[0]});
      return rows[0];
    });
    return NextResponse.json({ success: true, maxDiscountPercent: Number(result.max_discount_percent), updatedAt: result.updated_at });
  } catch {
    return NextResponse.json({ error: "Could not save discount policy." }, { status: 400 });
  }
}
