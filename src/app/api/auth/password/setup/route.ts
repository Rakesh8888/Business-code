import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentSession } from "@/lib/session";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const session = await currentSession();
    if (!session) return NextResponse.json({ error: "Sign in with your WhatsApp OTP first." }, { status: 401 });
    const body = await request.json();
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 10 || password.length > 128) {
      return NextResponse.json({ error: "Choose a password between 10 and 128 characters." }, { status: 400 });
    }
    const passwordHash = await hashPassword(password);
    const updated = await db()`
      UPDATE users SET password_hash = ${passwordHash}, password_failed_attempts = 0, password_locked_until = NULL
      WHERE id = ${session.userId} AND tenant_id = ${session.tenantId}
        AND active = true AND password_hash IS NULL
      RETURNING id
    `;
    if (!updated.length) return NextResponse.json({ error: "Password is already set for this account. Contact the owner to reset it." }, { status: 409 });
    return NextResponse.json({ success: true, message: "Password created. Next login requires password and WhatsApp OTP." });
  } catch {
    return NextResponse.json({ error: "Could not save password. Please try again." }, { status: 500 });
  }
}
