import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { requireSameOrigin } from "@/lib/http";
import { createSession } from "@/lib/session";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request); if (originError) return originError;
  try {
    const body = await request.json();
    const phone = String(body.phone ?? "").trim();
    const code = String(body.code ?? "").trim();
    if (!/^\+[1-9]\d{7,14}$/.test(phone) || !/^\d{6}$/.test(code)) return NextResponse.json({ error: "Enter the registered mobile number and 6-digit OTP." }, { status: 400 });
    const tenantId = getServerEnv("DEFAULT_TENANT_ID"), pepper = getServerEnv("SECURITY_ENCRYPTION_KEY");
    if (!tenantId || !pepper || pepper.length < 32) return NextResponse.json({ error: "SMS OTP verification is not configured." }, { status: 503 });
    const result = await db().begin(async tx => {
      const rows = await tx`SELECT c.id,c.otp_hash,c.attempts,c.expires_at,c.locked_until,u.id AS user_id,u.role
        FROM login_otp_challenges c JOIN users u ON u.tenant_id=c.tenant_id AND u.phone=c.phone
        WHERE c.tenant_id=${tenantId} AND c.phone=${phone} AND c.consumed_at IS NULL
          AND c.expires_at>now() AND u.role IN ('owner','admin') AND u.active=true AND u.disabled_at IS NULL
        ORDER BY c.created_at DESC LIMIT 1 FOR UPDATE OF c`;
      const row = rows[0];
      if (!row || Number(row.attempts) >= 3 || (row.locked_until && new Date(String(row.locked_until)).getTime() > Date.now())) return { kind: "invalid" as const };
      const expected = Buffer.from(String(row.otp_hash), "hex");
      const actual = createHmac("sha256", pepper).update(tenantId + ":" + phone + ":" + code).digest();
      const valid = expected.length === actual.length && timingSafeEqual(expected, actual);
      if (!valid) {
        await tx`UPDATE login_otp_challenges SET attempts=attempts+1, locked_until=CASE WHEN attempts+1>=3 THEN now()+interval '15 minutes' ELSE locked_until END WHERE id=${row.id}`;
        await tx`INSERT INTO auth_security_events(tenant_id,user_id,event_type,outcome,details) VALUES(${tenantId},${row.user_id},'login.otp','failure',${JSON.stringify({ channel:"sms" })}::jsonb)`;
        return { kind: "invalid" as const };
      }
      await tx`UPDATE login_otp_challenges SET consumed_at=now() WHERE id=${row.id} AND consumed_at IS NULL`;
      return { kind: "success" as const, userId: String(row.user_id), role: String(row.role) };
    });
    if (result.kind !== "success") return NextResponse.json({ error: "OTP is invalid, expired, or already used. Request a new OTP." }, { status: 401 });
    await createSession({ id: result.userId, tenantId, role: result.role }, { userAgent: request.headers.get("user-agent"), deviceLabel: request.headers.get("user-agent") });
    await db().unsafe("INSERT INTO auth_security_events(tenant_id,user_id,event_type,outcome,details) VALUES($1,$2,'login.otp','success',$3::jsonb)", [tenantId, result.userId, JSON.stringify({ channel:"sms", verified:true })]);
    return NextResponse.json({ success: true, role: result.role }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch { return NextResponse.json({ error: "OTP verification failed. Please try again." }, { status: 500 }); }
}
