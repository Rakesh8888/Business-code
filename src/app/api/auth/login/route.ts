import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createSession } from "@/lib/session";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!email || !password) return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    const tenantId = process.env.DEFAULT_TENANT_ID;
    if (!tenantId) return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });
    const rows = await db()`SELECT id, tenant_id, role, password_hash, active FROM users WHERE tenant_id = ${tenantId} AND email = ${email} LIMIT 1`;
    const user = rows[0];
    if (!user || !user.active || !(await verifyPassword(password, String(user.password_hash)))) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }
    await createSession({ id: String(user.id), tenantId: String(user.tenant_id), role: String(user.role) });
    return NextResponse.json({ success: true, role: user.role });
  } catch {
    return NextResponse.json({ error: "Unable to sign in. Check server configuration." }, { status: 500 });
  }
}
