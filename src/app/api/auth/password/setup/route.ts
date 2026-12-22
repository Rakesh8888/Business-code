import { SignJWT } from "jose";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { verifyTurnstile } from "@/lib/turnstile";
import { requireSameOrigin } from "@/lib/http";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";

function matches(candidate: string, expected: string) {
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function tokenDigest(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let failureStage = "request_body";
  try {
    const body = await request.json();
    failureStage = "environment_validation";
    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const expectedEmail = getServerEnv("OWNER_EMAIL")?.trim().toLowerCase();
    const expectedSetupSecret = getServerEnv("OWNER_SETUP_TOKEN");
    const sessionSecret = getServerEnv("SESSION_SECRET");

    const missing: string[] = [];
    if (!tenantId) missing.push("DEFAULT_TENANT_ID");
    if (!expectedEmail) missing.push("OWNER_EMAIL");
    if (!expectedSetupSecret || expectedSetupSecret.length < 32) {
      missing.push("OWNER_SETUP_TOKEN (must be at least 32 characters)");
    }
    if (!sessionSecret || sessionSecret.length < 32) {
      missing.push("SESSION_SECRET (must be at least 32 characters)");
    }
    if (missing.length) {
      return NextResponse.json(
        { error: "Owner setup is not configured. Check these server settings.", missing },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Explicit guard lets TypeScript narrow all required environment values.
    if (!tenantId || !expectedEmail || !expectedSetupSecret || !sessionSecret) {
      return NextResponse.json(
        { error: "Owner setup is not configured." },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    failureStage = "turnstile_verification";
    const captcha = await verifyTurnstile(body.captchaToken, request, "owner_setup");
    if (!captcha.configured) {
      return NextResponse.json({ error: "Security verification is not configured. Check TURNSTILE_SECRET_KEY." }, { status: 503 });
    }
    if (!captcha.success) {
      return NextResponse.json({ error: "Security verification failed. Please try again." }, { status: 403 });
    }

    const email = String(body.email ?? "").trim().toLowerCase();
    const fullName = String(body.fullName ?? "").trim().slice(0, 120);
    const phone = String(body.phone ?? "").trim();
    const town = typeof body.town === "string" ? body.town.trim().replace(/\s+/g, " ") : "";
    if (!town || town.length > 80 || /[,\n\r]/.test(town) || !/[\p{L}]/u.test(town)) {
      return NextResponse.json({ error: "Enter a valid shop town or city name (up to 80 characters)." }, { status: 400 });
    }
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) return NextResponse.json({ error: "Enter a valid owner mobile number with country code." }, { status: 400 });
    const suppliedSecret = typeof body.setupSecret === "string" ? body.setupSecret : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (email !== expectedEmail || !fullName || !matches(suppliedSecret, expectedSetupSecret)) {
      return NextResponse.json({ error: "Owner details or administrator setup key are incorrect." }, { status: 403 });
    }
    if (password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      return NextResponse.json({ error: "Use a 12–128 character password with uppercase, lowercase, a number and a symbol." }, { status: 400 });
    }

    failureStage = "password_hash";
    const passwordHash = await hashPassword(password);
    const invitationBytes = crypto.getRandomValues(new Uint8Array(32));
    const invitationToken = Buffer.from(invitationBytes).toString("base64url");
    const invitationHash = await tokenDigest(invitationToken);
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
    failureStage = "database_transaction_start";
    const outcome = await db().begin(async tx => {
      failureStage = "database_tenant_lock";
      const tenant = await tx`SELECT id,name FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
      if (!tenant[0]) return { kind: "tenant_missing" as const };
      failureStage = "database_existing_owner_check";
      const existing = await tx`SELECT id FROM users WHERE tenant_id = ${tenantId} LIMIT 1`;
      if (existing.length) return { kind: "already_setup" as const };

      failureStage = "database_town_update";
      await tx`UPDATE tenants SET address = ${town} WHERE id = ${tenantId}`;
      const branchRows = await tx`SELECT id FROM branches WHERE tenant_id=${tenantId} AND branch_code='BR-001' FOR UPDATE`;
      let defaultBranchId = branchRows[0]?.id;
      if (!defaultBranchId) {
        const createdBranch = await tx`INSERT INTO branches(tenant_id,branch_code,name,town,address) VALUES(${tenantId},'BR-001',${tenant[0].name},${town},${town}) RETURNING id`;
        defaultBranchId = createdBranch[0].id;
      } else {
        await tx`UPDATE branches SET town=${town},address=${town},updated_at=now() WHERE id=${defaultBranchId} AND tenant_id=${tenantId}`;
      }

      failureStage = "database_invitation_insert";
      const invitations = await tx`
        INSERT INTO owner_setup_invites (tenant_id, email, token_hash, expires_at, created_by)
        VALUES (${tenantId}, ${email}, ${invitationHash}, now() + interval '30 minutes', 'owner_setup_page')
        RETURNING id
      `;
      failureStage = "database_invitation_consume";
      const consumed = await tx`
        UPDATE owner_setup_invites SET consumed_at = now()
        WHERE id = ${invitations[0].id} AND consumed_at IS NULL AND expires_at > now()
        RETURNING id
      `;
      if (!consumed.length) return { kind: "invite_failed" as const };

      failureStage = "database_owner_insert";
      const rows = await tx`
        INSERT INTO users (tenant_id, branch_id, email, full_name, phone, password_hash, password_changed_at, role, active)
        VALUES (${tenantId}, ${defaultBranchId}, ${email}, ${fullName}, ${phone}, ${passwordHash}, now(), 'owner', true)
        RETURNING id, tenant_id, role
      `;
      const user = { id: String(rows[0].id), tenantId: String(rows[0].tenant_id), role: String(rows[0].role) };
      failureStage = "session_token_sign";
      const sessionToken = await new SignJWT({ tenantId: user.tenantId, role: user.role, passwordSetupRequired: false })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(user.id)
        .setJti(sessionId)
        .setIssuedAt()
        .setExpirationTime("12h")
        .sign(new TextEncoder().encode(sessionSecret));

      failureStage = "database_session_insert";
      await tx`
        INSERT INTO auth_sessions (id, tenant_id, user_id, token_hash, expires_at, user_agent, device_label)
        VALUES (${sessionId}, ${user.tenantId}, ${user.id}, ${await tokenDigest(sessionToken)}, ${expiresAt}, ${request.headers.get("user-agent")}, ${request.headers.get("user-agent")})
      `;
      failureStage = "database_audit_insert";
      await tx`
        INSERT INTO auth_security_events (tenant_id, user_id, event_type, outcome, details)
        VALUES (${tenantId}, ${user.id}, 'owner.setup', 'success', ${JSON.stringify({ invitationExpiryMinutes: 30, invitationConsumedInternally: true, sessionCreatedAtomically: true })}::jsonb)
      `;
      return { kind: "created" as const, sessionToken };
    });

    if (outcome.kind === "tenant_missing") return NextResponse.json({ error: "ERP test tenant was not found." }, { status: 503 });
    if (outcome.kind === "already_setup") return NextResponse.json({ error: "Owner setup has already been completed. Please sign in." }, { status: 409 });
    if (outcome.kind === "invite_failed") return NextResponse.json({ error: "Unable to complete the secure invitation step. Please try again." }, { status: 500 });

    failureStage = "session_cookie";
    const jar = await cookies();
    jar.set("siva_erp_session", outcome.sessionToken, {
      httpOnly: true,
      secure: new URL(request.url).protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return NextResponse.json({ success: true, role: "owner" }, { status: 201, headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    const reportedStage = detail.startsWith("password_hash:") ? detail : failureStage;
    console.error("Owner setup failed at stage:", reportedStage, error);
    return NextResponse.json({ error: "Unable to complete owner setup. Please try again.", diagnosticStage: reportedStage }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}