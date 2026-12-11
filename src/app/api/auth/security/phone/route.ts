import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin, requireSession } from "@/lib/http";
import { verifyPassword } from "@/lib/password";
import { writeAudit } from "@/lib/audit";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request); if (originError) return originError;
  const { session, response } = await requireSession();
  if (response) return response;
  try {
    const body = await request.json();
    const phone = String(body.phone ?? "").trim();
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return NextResponse.json({ error: "Enter mobile number with country code." }, { status: 400 });
    const rows = await db().unsafe("SELECT password_hash,role FROM users WHERE id=$1 AND tenant_id=$2 AND active=true", [session!.userId, session!.tenantId]);
    if (!rows[0]?.password_hash || !(await verifyPassword(currentPassword, String(rows[0].password_hash)))) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 403 });
    }
    await db().begin(async tx => {
      await tx`UPDATE users SET phone=${phone} WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
      await tx`INSERT INTO auth_security_events(tenant_id,user_id,event_type,outcome,details)
        VALUES(${session!.tenantId},${session!.userId},'account.phone.updated','success',${JSON.stringify({ role: String(rows[0].role) })}::jsonb)`;
      await writeAudit(tx, { tenantId: session!.tenantId, actorUserId: session!.userId, actorRole: session!.role, action: "account.phone.updated", entityType: "user", entityId: session!.userId, summary: "Updated sign-in mobile number", afterData: { phoneLast4: phone.slice(-4) } });
    });
    return NextResponse.json({ success: true, message: "Mobile number updated. Future Owner/Admin sign-ins will use this number." }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const msg = String(error);
    return NextResponse.json({ error: msg.includes("unique") ? "This mobile number is already registered." : "Could not update mobile number." }, { status: 400 });
  }
}
