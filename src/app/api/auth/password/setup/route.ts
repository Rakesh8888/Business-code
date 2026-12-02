import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { verifyTurnstile } from "@/lib/turnstile";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/session";

export const runtime = "nodejs";

function safeSecretMatch(candidate: string, expected: string) {
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const captcha = await verifyTurnstile(body.captchaToken, request, "owner_setup");
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please try again." }, { status: 403 });

    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const expectedEmail = getServerEnv("OWNER_EMAIL")?.trim().toLowerCase();
    const setupToken = getServerEnv("OWNER_SETUP_TOKEN");
    if (!tenantId || !expectedEmail || !setupToken || setupToken.length < 32) {
      return NextResponse.json({ error: "Owner setup is not configured. Ask the system administrator to finish setup." }, { status: 503 });
    }

    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.fullName ?? "").trim().slice(0, 120);
    const token = typeof body.setupToken === "string" ? body.setupToken : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (email !== expectedEmail || !fullName || token.length < 32 || token.length > 256 ||
        !safeSecretMatch(token, setupToken) || password.length < 10 || password.length > 128) {
      return NextResponse.json({ error: "The setup details are invalid. Check the registered owner email, setup code and password." }, { status: 400 });
    }

    const passwordHash = await hashPassword(password);
    const outcome = await db().begin(async tx => {
      const tenant = await tx`SELECT id FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
      if (!tenant[0]) return { kind: "tenant_missing" as const };
      const existing = await tx`SELECT id FROM users WHERE tenant_id = ${tenantId} LIMIT 1`;
      if (existing.length) return { kind: "already_setup" as const };
      const rows = await tx`
        INSERT INTO users (tenant_id, email, full_name, password_hash, role, active)
        VALUES (${tenantId}, ${email}, ${fullName}, ${passwordHash}, 'owner', true)
        RETURNING id, tenant_id, role
      `;
      return { kind: "created" as const, user: { id: String(rows[0].id), tenantId: String(rows[0].tenant_id), role: String(rows[0].role) } };
    });

    if (outcome.kind === "tenant_missing") return NextResponse.json({ error: "ERP test tenant was not found." }, { status: 503 });
    if (outcome.kind === "already_setup") return NextResponse.json({ error: "Owner setup has already been completed. Please sign in." }, { status: 409 });
    await createSession(outcome.user, { userAgent: request.headers.get("user-agent"), deviceLabel: request.headers.get("user-agent") });
    return NextResponse.json({ success: true, role: "owner" }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Unable to complete owner setup. Please try again." }, { status: 500 });
  }
}
