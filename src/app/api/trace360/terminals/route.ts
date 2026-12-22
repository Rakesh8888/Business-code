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

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;
  const denied = await requireFeature(session!.tenantId, "trace360");
  if (denied) return denied;
  try {
    const body = await request.json();
    const userId = String(body.userId || "");
    const terminalId = String(body.terminalId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(terminalId)) {
      return NextResponse.json({ error: "Choose a valid employee and POS terminal." }, { status: 400 });
    }
    const updated = await db().begin(async tx => {
      const terminal = await tx`SELECT id,branch_id,terminal_code FROM pos_terminals WHERE id=${terminalId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
      if (!terminal.length) return { kind: "terminal_missing" as const };
      const user = await tx`SELECT id,role,branch_id FROM users WHERE id=${userId} AND tenant_id=${session!.tenantId} AND active=true FOR UPDATE`;
      if (!user.length || user[0].role === "owner") return { kind: "user_missing" as const };
      await tx`UPDATE users SET branch_id=${terminal[0].branch_id},pos_terminal_id=${terminalId} WHERE id=${userId} AND tenant_id=${session!.tenantId}`;
      await tx`UPDATE auth_sessions SET revoked_at=now(),revoke_reason='branch_terminal_assignment_changed' WHERE tenant_id=${session!.tenantId} AND user_id=${userId} AND revoked_at IS NULL`;
      await writeAudit(tx,{tenantId:session!.tenantId,actorUserId:session!.userId,actorRole:session!.role,action:"trace360.terminal.assigned",entityType:"user",entityId:userId,summary:"Assigned "+String(terminal[0].terminal_code)+" to employee",beforeData:{branchId:user[0].branch_id},afterData:{branchId:terminal[0].branch_id,posTerminalId:terminalId,terminalCode:terminal[0].terminal_code}});
      return { kind: "updated" as const, branchId: terminal[0].branch_id, terminalCode: terminal[0].terminal_code };
    });
    if (updated.kind === "terminal_missing") return NextResponse.json({ error: "POS terminal not found or inactive." }, { status: 404 });
    if (updated.kind === "user_missing") return NextResponse.json({ error: "Employee not found or cannot be assigned." }, { status: 404 });
    return NextResponse.json({ success: true, assignment: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not assign POS terminal." }, { status: 400 });
  }
}
