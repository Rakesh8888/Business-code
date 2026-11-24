import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { createSession } from "@/lib/session";

export const runtime = "nodejs";
const normalizePhone = (value: unknown) => {
  const raw = String(value ?? "").trim().replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : null;
};
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const phone = normalizePhone(body.phone);
    const otp = String(body.otp ?? "").trim();
    if (!phone || !/^\d{6}$/.test(otp)) return NextResponse.json({ error: "Enter a valid mobile number and 6-digit OTP." }, { status: 400 });
    const tenantId = process.env.DEFAULT_TENANT_ID;
    if (!tenantId) return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });
    const sql = db();
    const challenges = await sql`SELECT id, otp_hash, attempts FROM login_otp_challenges WHERE tenant_id = ${tenantId} AND phone = ${phone} AND consumed_at IS NULL AND expires_at > now() AND attempts < 3 AND (locked_until IS NULL OR locked_until <= now()) ORDER BY created_at DESC LIMIT 1`;
    const challenge = challenges[0];
    if (!challenge) return NextResponse.json({ error: "OTP expired or not found. Request a new OTP." }, { status: 401 });
    const expected = String(challenge.otp_hash);
    const actual = createHash("sha256").update(tenantId + ":" + phone + ":" + otp + ":" + (process.env.OTP_HASH_SECRET || process.env.SESSION_SECRET || "")).digest("hex");
    const match = expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
    if (!match) {
      await sql`UPDATE login_otp_challenges SET attempts = attempts + 1, locked_until = CASE WHEN attempts + 1 >= 3 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id = ${challenge.id}`;
      return NextResponse.json({ error: "Incorrect OTP. Please try again." }, { status: 401 });
    }
    const users = await sql`SELECT id, tenant_id, role FROM users WHERE tenant_id = ${tenantId} AND phone = ${phone} AND active = true LIMIT 1`;
    const user = users[0];
    if (!user) return NextResponse.json({ error: "This account is inactive or not registered." }, { status: 403 });
    await sql`UPDATE login_otp_challenges SET consumed_at = now() WHERE id = ${challenge.id}`;
    await createSession({ id: String(user.id), tenantId: String(user.tenant_id), role: String(user.role) });
    return NextResponse.json({ success: true, role: user.role });
  } catch {
    return NextResponse.json({ error: "Unable to verify OTP. Check server configuration." }, { status: 500 });
  }
}
