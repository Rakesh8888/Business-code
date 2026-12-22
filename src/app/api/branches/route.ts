import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { requireFeature } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession({ roles: ["owner", "admin", "manager"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  const rows = await db()`
    SELECT b.id, b.branch_code, b.name, b.town, b.address, b.phone, b.active,
      count(DISTINCT u.id)::int AS employee_count
    FROM branches b
    LEFT JOIN users u ON u.tenant_id=b.tenant_id AND u.branch_id=b.id AND u.active=true AND u.disabled_at IS NULL
    WHERE b.tenant_id=${session!.tenantId}
    GROUP BY b.id
    ORDER BY b.branch_code
  `;
  return NextResponse.json({ branches: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body = await request.json();
    const name = String(body.name || "").trim().replace(/\s+/g, " ");
    const town = String(body.town || "").trim().replace(/\s+/g, " ");
    const address = body.address == null ? null : String(body.address).trim().slice(0, 240);
    const phone = body.phone == null ? null : String(body.phone).trim().slice(0, 32);
    if (name.length < 2 || name.length > 100 || town.length < 2 || town.length > 80 || /[\r\n]/.test(town)) {
      return NextResponse.json({ error: "Enter a valid branch name and town." }, { status: 400 });
    }
    const created = await db().begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${session!.tenantId}::text))`;
      const [count, subscription] = await Promise.all([
        tx`SELECT count(*)::int AS total FROM branches WHERE tenant_id=${session!.tenantId}`,
        tx`SELECT plan_key FROM tenant_subscriptions WHERE tenant_id=${session!.tenantId} AND status IN ('active','trial') AND (expires_at IS NULL OR expires_at > now()) LIMIT 1`,
      ]);
      const planKey = String(subscription[0]?.plan_key || "basic");
      const branchLimit = planKey === "premium" ? 100 : planKey === "standard" ? 25 : 5;
      if (Number(count[0].total) >= branchLimit) throw new Error("Your " + planKey + " plan allows up to " + branchLimit + " branches. Upgrade the subscription to add more.");
      const next = Number(count[0].total) + 1;
      const code = "BR-" + String(next).padStart(3, "0");
      const rows = await tx`INSERT INTO branches(tenant_id,branch_code,name,town,address,phone)
        VALUES(${session!.tenantId},${code},${name},${town},${address},${phone})
        RETURNING id,branch_code,name,town,address,phone,active`;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role,
        action: "branch.created", entityType: "branch", entityId: String(rows[0].id),
        summary: "Created branch " + code + " (" + name + ")", afterData: rows[0] });
      return rows[0];
    });
    return NextResponse.json({ branch: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create branch." }, { status: 400 });
  }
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
    const branchId = String(body.branchId || "");
    const name = String(body.name || "").trim().replace(/\s+/g," ");
    const town = String(body.town || "").trim().replace(/\s+/g," ");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(branchId) ||
        name.length<2 || name.length>100 || town.length<2 || town.length>80 || /[\r\n]/.test(town)) {
      return NextResponse.json({error:"Enter a valid branch, name and town."},{status:400});
    }
    const updated = await db().begin(async tx => {
      const before = await tx`SELECT id,branch_code,name,town FROM branches WHERE id=${branchId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
      if (!before.length) return null;
      const rows = await tx`UPDATE branches SET name=${name},town=${town},updated_at=now()
        WHERE id=${branchId} AND tenant_id=${session!.tenantId}
        RETURNING id,branch_code,name,town`;
      if (String(before[0].branch_code)==="BR-001") {
        await tx`UPDATE tenants SET name=${name},address=${town} WHERE id=${session!.tenantId}`;
      }
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"branch.updated",entityType:"branch",entityId:branchId,summary:"Updated branch "+String(rows[0].branch_code),beforeData:before[0],afterData:rows[0]});
      return rows[0];
    });
    if (!updated) return NextResponse.json({error:"Branch not found or inactive."},{status:404});
    return NextResponse.json({success:true,branch:updated},{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return NextResponse.json({error:error instanceof Error?error.message:"Could not update branch."},{status:400});
  }
}
