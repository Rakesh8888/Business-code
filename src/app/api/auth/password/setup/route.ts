import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { verifyTurnstile } from "@/lib/turnstile";
import { requireSameOrigin } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { createSession } from "@/lib/session";

export const runtime = "nodejs";

function matches(candidate: string, expected: string) {
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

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
    const expectedSetupSecret = getServerEnv("OWNER_SETUP_TOKEN");
    const missing: string[] = [];
    if (!tenantId) missing.push("DEFAULT_TENANT_ID");
    if (!expectedEmail) missing.push("OWNER_EMAIL");
    if (!expectedSetupSecret || expectedSetupSecret.length < 32) {
      missing.push("OWNER_SETUP_TOKEN (must be at least 32 characters)");
    }
    if (missing.length) {
      return NextResponse.json(
        { error: "Owner setup is not configured. Check these server settings.", missing },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.fullName ?? "").trim().slice(0, 120);
    const suppliedSecret = typeof body.setupSecret === "string" ? body.setupSecret : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (email !== expectedEmail || !fullName || !matches(suppliedSecret, expectedSetupSecret)) {
      return NextResponse.json({ error: "Owner details or administrator setup key are incorrect." }, { status: 403 });
    }
    if (password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      return NextResponse.json({ error: "Use a 12–128 character password with uppercase, lowercase, a number and a symbol." }, { status: 400 });
    }

    const passwordHash = await hashPassword(password);
    const invitationToken = randomBytes(32).toString("base64url");
    const invitationHash = tokenDigest(invitationToken);
    const outcome = await db().begin(async tx => {
      const tenant = await tx`SELECT id FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
      if (!tenant[0]) return { kind: "tenant_missing" as const };
      const existing = await tx`SELECT id FROM users WHERE tenant_id = ${tenantId} LIMIT 1`;
      if (existing.length) return { kind: "already_setup" as const };

      // Create and consume the one-time invitation inside this same transaction.
      // The token is never returned to the browser or exposed to the user.
      const invitations = await tx`
        INSERT INTO owner_setup_invites (tenant_id, email, token_hash, expires_at, created_by)
        VALUES (${tenantId}, ${email}, ${invitationHash}, now() + interval '30 minutes', 'owner_setup_page')
        RETURNING id
      `;
      const consumed = await tx`
        UPDATE owner_setup_invites SET consumed_at = now()
        WHERE id = ${invitations[0].id} AND consumed_at IS NULL AND expires_at > now()
        RETURNING id
      `;
      if (!consumed.length) return { kind: "invite_failed" as const };

      const rows = await tx`
        INSERT INTO users (tenant_id, email, full_name, password_hash, password_changed_at, role, active)
        VALUES (${tenantId}, ${email}, ${fullName}, ${passwordHash}, now(), 'owner', true)
        RETURNING id, tenant_id, role
      `;
      await tx`
        INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, details)
        VALUES (${tenantId}, ${rows[0].id}, 'owner.setup', 'success', ${JSON.stringify({ invitationExpiryMinutes: 30, invitationConsumedInternally: true })}::jsonb)
      `;
      return { kind: "created" as const, user: { id: String(rows[0].id), tenantId: String(rows[0].tenant_id), role: String(rows[0].role) } };
    });

    if (outcome.kind === "tenant_missing") return NextResponse.json({ error: "ERP test tenant was not found." }, { status: 503 });
    if (outcome.kind === "already_setup") return NextResponse.json({ error: "Owner setup has already been completed. Please sign in." }, { status: 409 });
    if (outcome.kind === "invite_failed") return NextResponse.json({ error: "Unable to complete the secure invitation step. Please try again." }, { status: 500 });

    await createSession(outcome.user, { userAgent: request.headers.get("user-agent"), deviceLabel: request.headers.get("user-agent") });
    return NextResponse.json({ success: true, role: "owner" }, { status: 201, headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Unable to complete owner setup. Please try again." }, { status: 500 });
  }
}
