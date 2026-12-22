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
  const rows = await db()`
    SELECT pt.id,pt.branch_id,pt.terminal_code,pt.label,pt.active,b.branch_code,b.name AS branch_name
    FROM pos_terminals pt JOIN branches b ON b.id=pt.branch_id AND b.tenant_id=pt.tenant_id
    WHERE pt.tenant_id=${session!.tenantId} ORDER BY b.branch_code,pt.terminal_code
  `;
  return NextResponse.json({ terminals: rows }, { headers: { "Cache-Control": "no-store" } });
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
    const branchId = String(body.branchId || "");
    const label = String(body.label || "").trim().replace(/\s+/g," ").slice(0,100);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(branchId) || label.length < 2) {
      return NextResponse.json({ error: "Choose a branch and enter a terminal label." }, { status: 400 });
    }
    const created = await db().begin(async tx => {
      const branch = await tx`SELECT id,branch_code FROM branches WHERE id=${branchId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
      if (!branch.length) throw new Error("Branch not found or inactive.");
      const count = await tx`SELECT count(*)::int AS total FROM pos_terminals WHERE tenant_id=${session!.tenantId} AND branch_id=${branchId}`;
      const terminalCode = "POS-" + String(Number(count[0].total)+1).padStart(2,"0");
      const rows = await tx`INSERT INTO pos_terminals(tenant_id,branch_id,terminal_code,label,created_by)
        VALUES(${session!.tenantId},${branchId},${terminalCode},${label},${session!.userId})
        RETURNING id,branch_id,terminal_code,label,active`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.terminal.created",entityType:"pos_terminal",entityId:String(rows[0].id),summary:"Registered "+terminalCode+" for branch "+String(branch[0].branch_code),afterData:rows[0]});
      return rows[0];
    });
    return NextResponse.json({ terminal: created }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not register POS terminal." }, { status: 400 });
  }
}
