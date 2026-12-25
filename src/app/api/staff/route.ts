import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { requireFeature, featurePlanEntitled } from "@/lib/features";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+[1-9]\d{7,14}$/;

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "staff");
  if (disabled && !(await featurePlanEntitled(session!.tenantId, "trace360"))) return disabled;
  if (!["owner", "admin"].includes(session!.role)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  const rows = await db().unsafe(
    'SELECT u.id, u.employee_code AS "employeeCode", u.email, u.full_name AS "fullName", u.phone, u.phone_verified_at AS "phoneVerifiedAt", u.role, u.active, u.branch_id AS "branchId", b.branch_code AS "branchCode", b.name AS "branchName", u.pos_terminal_id AS "posTerminalId", pt.terminal_code AS "terminalCode", u.created_at AS "createdAt" FROM users u LEFT JOIN branches b ON b.id=u.branch_id AND b.tenant_id=u.tenant_id LEFT JOIN pos_terminals pt ON pt.id=u.pos_terminal_id AND pt.tenant_id=u.tenant_id WHERE u.tenant_id=$1 ORDER BY u.created_at DESC LIMIT 200',
    [session!.tenantId]
  );
  return NextResponse.json({ staff: rows }, { headers: { "Cache-Control": "no-store", "Vary": "Cookie" } });
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "staff");
  if (disabled) return disabled;
  if (!["owner", "admin"].includes(session!.role)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  try {
    const body = await request.json();
    const fullName = String(body.fullName || "").trim().slice(0, 120);
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").trim() || null;
    const password = typeof body.password === "string" ? body.password : "";
    const role = String(body.role || "cashier");
    if (!fullName || !emailPattern.test(email) || email.length > 254 || password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      return NextResponse.json({ error: "Use a 12–128 character password with uppercase, lowercase, a number and a symbol." }, { status: 400 });
    }
    if (phone && !phonePattern.test(phone)) {
      return NextResponse.json({ error: "Enter a valid mobile number with country code, e.g. +919876543210." }, { status: 400 });
    }
    if (role === "admin" && !phone) {
      return NextResponse.json({ error: "An Admin account requires a registered mobile number for SMS OTP login." }, { status: 400 });
    }
    if (!["admin", "manager", "cashier"].includes(role)) {
      return NextResponse.json({ error: "Choose a valid staff role." }, { status: 400 });
    }
    if (session!.role === "admin" && role === "admin") {
      return NextResponse.json({ error: "An admin cannot create another admin account." }, { status: 403 });
    }
    const passwordHash = await hashPassword(password);
    const requestedBranchId = typeof body.branchId === "string" ? body.branchId : null;
    const created = await db().begin(async tx => {
      const branchRows = requestedBranchId
        ? await tx.unsafe("SELECT id,branch_code FROM branches WHERE id=$1 AND tenant_id=$2 AND active=true", [requestedBranchId, session!.tenantId])
        : await tx.unsafe("SELECT id,branch_code FROM branches WHERE tenant_id=$1 AND branch_code='BR-001' AND active=true LIMIT 1", [session!.tenantId]);
      if (!branchRows[0]) throw new Error("Choose an active branch for this employee.");
      if (role === "admin") {
        const verification = await tx.unsafe(
          "SELECT id FROM staff_phone_verifications WHERE tenant_id=$1 AND created_by=$2 AND phone=$3 AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at>now() AND (locked_until IS NULL OR locked_until<=now()) FOR UPDATE",
          [session!.tenantId, session!.userId, phone]
        );
        if (!verification[0]) throw new Error("STAFF_PHONE_NOT_VERIFIED");
        await tx.unsafe("UPDATE staff_phone_verifications SET consumed_at=now() WHERE id=$1 AND consumed_at IS NULL", [verification[0].id]);
      }
      const rows = await tx.unsafe(
        'INSERT INTO users(tenant_id, branch_id, email, full_name, phone, phone_verified_at, password_hash, password_changed_at, role, active) VALUES($1,$2,$3,$4,$5,CASE WHEN $7=\'admin\' THEN now() ELSE NULL END,$6,now(),$7,true) RETURNING id, email, full_name AS "fullName", phone, phone_verified_at AS "phoneVerifiedAt", role, active, branch_id AS "branchId", created_at AS "createdAt"',
        [session!.tenantId, branchRows[0].id, email, fullName, phone, passwordHash, role]
      );
      await tx.unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details) VALUES ($1,$2,'staff.created','success',$3::jsonb)",
        [session!.tenantId, session!.userId, JSON.stringify({ staffUserId: rows[0].id, assignedRole: role })]
      );
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "staff.created", entityType: "user", entityId: String(rows[0].id), summary: `Created ${role} account for ${fullName}`, afterData: { email, fullName, role, active: true, branchId: branchRows[0].id, branchCode: branchRows[0].branch_code } });
      return rows[0];
    });
    return NextResponse.json({ staff: created }, { status: 201 });
  } catch (error) {
    const message = String(error);
    if (message.includes("STAFF_PHONE_NOT_VERIFIED")) return NextResponse.json({ error: "Verify the mobile number by SMS before creating an Admin account." }, { status: 400 });
    return NextResponse.json({ error: message.includes("unique") ? "This email address or mobile number is already registered." : "Could not create staff account." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  const disabled = await requireFeature(session!.tenantId, "staff");
  if (disabled) return disabled;
  if (!["owner", "admin"].includes(session!.role)) {
    return NextResponse.json({ error: "Permission denied." }, { status: 403 });
  }
  try {
    const body = await request.json();
    const userId = typeof body.userId === "string" ? body.userId : "";
    const active = typeof body.active === "boolean" ? body.active : undefined;
    const requestedRole = typeof body.role === "string" ? body.role : undefined;
    const requestedBranchId = typeof body.branchId === "string" ? body.branchId : undefined;
    if (!userId || (active === undefined && requestedRole === undefined && requestedBranchId === undefined)) {
      return NextResponse.json({ error: "Provide a staff userId and an active or role change." }, { status: 400 });
    }
    if (userId === session!.userId && active === false) {
      return NextResponse.json({ error: "You cannot deactivate your own signed-in account." }, { status: 400 });
    }
    if (requestedRole && !["admin", "manager", "cashier"].includes(requestedRole)) {
      return NextResponse.json({ error: "Invalid staff role." }, { status: 400 });
    }
    if (session!.role === "admin" && requestedRole === "admin") {
      return NextResponse.json({ error: "Only the Owner can assign the Admin role." }, { status: 403 });
    }

    const result = await db().begin(async tx => {
      const targetRows = await tx.unsafe(
        "SELECT id, role, active, phone, phone_verified_at, branch_id FROM users WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
        [userId, session!.tenantId]
      );
      const target = targetRows[0];
      if (!target) return { kind: "missing" as const };
      if (String(target.role) === "owner") return { kind: "protected" as const };
      if (session!.role === "admin" && String(target.role) === "admin") return { kind: "protected" as const };
      const nextRole = requestedRole ?? String(target.role);
      if (nextRole === "admin" && !target.phone) return { kind: "phone_required" as const };
      if (nextRole === "admin" && !target.phone_verified_at) {
        const verification = await tx.unsafe(
          "SELECT id FROM staff_phone_verifications WHERE tenant_id=$1 AND created_by=$2 AND phone=$3 AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at>now() AND (locked_until IS NULL OR locked_until<=now()) FOR UPDATE",
          [session!.tenantId, session!.userId, String(target.phone)]
        );
        if (!verification[0]) return { kind: "phone_unverified" as const };
        await tx.unsafe("UPDATE staff_phone_verifications SET consumed_at=now() WHERE id=$1 AND consumed_at IS NULL", [verification[0].id]);
        await tx.unsafe("UPDATE users SET phone_verified_at=now() WHERE id=$1 AND tenant_id=$2", [userId, session!.tenantId]);
      }
      const nextActive = active ?? (target.active === true);
      let nextBranchId = target.branch_id ? String(target.branch_id) : null;
      if (requestedBranchId !== undefined) {
        const branchRows = await tx.unsafe("SELECT id FROM branches WHERE id=$1 AND tenant_id=$2 AND active=true", [requestedBranchId, session!.tenantId]);
        if (!branchRows[0]) return { kind: "branch_missing" as const };
        nextBranchId = String(branchRows[0].id);
      }
      await tx.unsafe(
        "UPDATE users SET role=$1, active=$2, branch_id=$3, pos_terminal_id=CASE WHEN branch_id IS DISTINCT FROM $3 THEN NULL ELSE pos_terminal_id END, disabled_at=CASE WHEN $2 THEN NULL ELSE now() END WHERE id=$4 AND tenant_id=$5",
        [nextRole, nextActive, nextBranchId, userId, session!.tenantId]
      );
      if (!nextActive || nextRole !== String(target.role) || nextBranchId !== (target.branch_id ? String(target.branch_id) : null)) {
        await tx.unsafe(
          "UPDATE auth_sessions SET revoked_at=now(), revoke_reason=$1 WHERE tenant_id=$2 AND user_id=$3 AND revoked_at IS NULL",
          [!nextActive ? "staff_deactivated" : "staff_role_changed", session!.tenantId, userId]
        );
      }
      await tx.unsafe(
        "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details) VALUES ($1,$2,'staff.updated','success',$3::jsonb)",
        [session!.tenantId, session!.userId, JSON.stringify({ staffUserId: userId, oldRole: String(target.role), newRole: nextRole, active: nextActive })]
      );
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "staff.updated", entityType: "user", entityId: userId, summary: `Updated staff access: ${String(target.role)} → ${nextRole}; active: ${nextActive}`, beforeData: { role: String(target.role), active: target.active === true }, afterData: { role: nextRole, active: nextActive, branchId: nextBranchId } });
      return { kind: "updated" as const, role: nextRole, active: nextActive, branchId: nextBranchId };
    });
    if (result.kind === "missing") return NextResponse.json({ error: "Staff account not found." }, { status: 404 });
    if (result.kind === "protected") return NextResponse.json({ error: "This account cannot be changed by your role." }, { status: 403 });
    if (result.kind === "phone_required") return NextResponse.json({ error: "Add and verify a mobile number before assigning the Admin role." }, { status: 400 });
    if (result.kind === "phone_unverified") return NextResponse.json({ error: "Verify this staff member’s mobile number by SMS before assigning the Admin role." }, { status: 400 });
    if (result.kind === "branch_missing") return NextResponse.json({ error: "Selected branch was not found or is inactive." }, { status: 404 });
    return NextResponse.json({ success: true, staff: { id: userId, role: result.role, active: result.active, branchId: result.branchId } });
  } catch {
    return NextResponse.json({ error: "Could not update staff account." }, { status: 400 });
  }
}
