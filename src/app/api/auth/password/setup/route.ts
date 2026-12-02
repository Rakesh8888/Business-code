import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { verifyTurnstile } from "@/lib/turnstile";
import { requireSameOrigin } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/session";

export const runtime = "nodejs";

function tokenDigest(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const body = await request.json();
    const captcha = await verifyTurnstile(body.captchaToken, request, "owner_setup");
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please try again." }, { status: 403 });

    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const expectedEmail = getServerEnv("OWNER_EMAIL")?.trim().toLowerCase();
    if (!tenantId || !expectedEmail) return NextResponse.json({ error: "Owner setup is not configured." }, { status: 503 });

    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.fullName ?? "").trim().slice(0, 120);
    const token = typeof body.setupToken === "string" ? body.setupToken : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (email !== expectedEmail || !fullName || token.length < 32 || token.length > 128 ||
        password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      return NextResponse.json({ error: "Use a 12–128 character password with uppercase, lowercase, a number and a symbol." }, { status: 400 });
    }

    const passwordHash = await hashPassword(password);
    const inviteHash = tokenDigest(token);
    const outcome = await db().begin(async tx => {
      const tenant = await tx`SELECT id FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
      if (!tenant[0]) return { kind: "tenant_missing" as const };
      const existing = await tx`SELECT id FROM users WHERE tenant_id = ${tenantId} LIMIT 1`;
      if (existing.length) return { kind: "already_setup" as const };

      const invite = await tx`
        SELECT id FROM owner_setup_invites
        WHERE tenant_id = ${tenantId} AND email = ${email}
          AND token_hash = ${inviteHash} AND consumed_at IS NULL
          AND expires_at > now()
        LIMIT 1 FOR UPDATE
      `;
      if (!invite.length) return { kind: "invalid_invite" as const };

      const consumed = await tx`
        UPDATE owner_setup_invites SET consumed_at = now()
        WHERE id = ${invite[0].id} AND consumed_at IS NULL AND expires_at > now()
        RETURNING id
      `;
      if (!consumed.length) return { kind: "invalid_invite" as const };

      const rows = await tx`
        INSERT INTO users (tenant_id, email, full_name, password_hash, password_changed_at, role, active)
        VALUES (${tenantId}, ${email}, ${fullName}, ${passwordHash}, now(), 'owner', true)
        RETURNING id, tenant_id, role
      `;
      await tx`
        INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, details)
        VALUES (${tenantId}, ${rows[0].id}, 'owner.setup', 'success', ${JSON.stringify({ invitationExpiryMinutes: 30 })}::jsonb)
      `;
      return { kind: "created" as const, user: { id: String(rows[0].id), tenantId: String(rows[0].tenant_id), role: String(rows[0].role) } };
    });

    if (outcome.kind === "tenant_missing") return NextResponse.json({ error: "ERP test tenant was not found." }, { status: 503 });
    if (outcome.kind === "already_setup") return NextResponse.json({ error: "Owner setup has already been completed. Please sign in." }, { status: 409 });
    if (outcome.kind === "invalid_invite") return NextResponse.json({ error: "This invitation is invalid, expired, or already used. Generate a new invitation." }, { status: 410 });

    await createSession(outcome.user, { userAgent: request.headers.get("user-agent"), deviceLabel: request.headers.get("user-agent") });
    return NextResponse.json({ success: true, role: "owner" }, { status: 201, headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Unable to complete owner setup. Please try again." }, { status: 500 });
  }
}
