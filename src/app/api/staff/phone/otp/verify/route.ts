import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { getServerEnv } from "@/lib/server-env";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const { session, response } = await requireSession({ roles: ["owner", "admin"] });
  if (response) return response;

  try {
    const body = await request.json();
    const phone = String(body.phone ?? "").trim();
    const code = String(body.code ?? "").trim();
    if (!/^\\+[1-9]\\d{7,14}$/.test(phone) || !/^\\d{6}$/.test(code)) {
      return NextResponse.json({ error: "Enter the mobile number and its 6-digit OTP." }, { status: 400 });
    }

    const pepper = getServerEnv("SECURITY_ENCRYPTION_KEY");
    if (!pepper || pepper.length < 32) {
      return NextResponse.json({ error: "Staff mobile verification is not configured." }, { status: 503 });
    }

    const result = await db().begin(async tx => {
      const rows = await tx`SELECT id,otp_hash,attempts,expires_at,locked_until,verified_at
        FROM staff_phone_verifications
        WHERE tenant_id=${session!.tenantId} AND created_by=${session!.userId} AND phone=${phone}
          AND consumed_at IS NULL
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`;
      const row = rows[0];
      if (!row || row.verified_at || new Date(String(row.expires_at)).getTime() <= Date.now()
        || Number(row.attempts) >= 3
        || (row.locked_until && new Date(String(row.locked_until)).getTime() > Date.now())) {
        return { kind: "invalid" as const };
      }

      const expected = Buffer.from(String(row.otp_hash), "hex");
      const actual = createHmac("sha256", pepper)
        .update([session!.tenantId, session!.userId, phone, code].join(":"))
        .digest();
      const valid = expected.length === actual.length && timingSafeEqual(expected, actual);
      if (!valid) {
        await tx`UPDATE staff_phone_verifications
          SET attempts=attempts+1,
              locked_until=CASE WHEN attempts+1>=3 THEN now()+interval '15 minutes' ELSE locked_until END
          WHERE id=${row.id}`;
        return { kind: "invalid" as const };
      }

      await tx`UPDATE staff_phone_verifications SET verified_at=now()
        WHERE id=${row.id} AND verified_at IS NULL AND consumed_at IS NULL`;
      return { kind: "verified" as const };
    });

    if (result.kind !== "verified") {
      return NextResponse.json({ error: "OTP is invalid, expired, or already used. Request a new OTP." }, { status: 401 });
    }
    return NextResponse.json({ success: true, message: "Mobile number verified. Complete staff account creation within 10 minutes." }, {
      headers: { "Cache-Control": "no-store, max-age=0" }
    });
  } catch {
    return NextResponse.json({ error: "Mobile verification failed. Please try again." }, {
      status: 500, headers: { "Cache-Control": "no-store" }
    });
  }
}
