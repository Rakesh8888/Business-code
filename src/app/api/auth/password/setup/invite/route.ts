import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { verifyTurnstile } from "@/lib/turnstile";
import { requireSameOrigin } from "@/lib/http";

export const runtime = "nodejs";

function matches(candidate: string, expected: string) {
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  try {
    const body = await request.json();
    const captcha = await verifyTurnstile(body.captchaToken, request, "owner_invite");
    if (!captcha.configured) return NextResponse.json({ error: "Security verification is not configured." }, { status: 503 });
    if (!captcha.success) return NextResponse.json({ error: "Security verification failed. Please try again." }, { status: 403 });

    const tenantId = getServerEnv("DEFAULT_TENANT_ID");
    const expectedEmail = getServerEnv("OWNER_EMAIL")?.trim().toLowerCase();
    const setupSecret = getServerEnv("OWNER_SETUP_TOKEN");
    const email = String(body.email ?? "").trim().toLowerCase();
    const suppliedSecret = typeof body.setupSecret === "string" ? body.setupSecret : "";
    const missing: string[] = [];
    if (!tenantId) missing.push("DEFAULT_TENANT_ID");
    if (!expectedEmail) missing.push("OWNER_EMAIL");
    if (!setupSecret || setupSecret.length < 32) missing.push("OWNER_SETUP_TOKEN (must be at least 32 characters)");
    if (missing.length) {
      return NextResponse.json(
        { error: "Owner invitation is not configured.", missing },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
    const validTenantId = tenantId as string;
    if (email !== expectedEmail || !matches(suppliedSecret, setupSecret!)) {
      return NextResponse.json({ error: "Owner email or administrator setup key is incorrect." }, { status: 403 });
    }

    const inviteBytes = crypto.getRandomValues(new Uint8Array(32));
    const inviteToken = Buffer.from(inviteBytes).toString("base64url");
    const digestBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(inviteToken));
    const digest = Array.from(new Uint8Array(digestBytes), byte => byte.toString(16).padStart(2, "0")).join("");
    const result = await db().begin(async tx => {
      const tenant = await tx`SELECT id FROM tenants WHERE id = ${validTenantId} FOR UPDATE`;
      if (!tenant[0]) return "tenant_missing" as const;
      const users = await tx`SELECT id FROM users WHERE tenant_id = ${validTenantId} LIMIT 1`;
      if (users.length) return "already_setup" as const;
      await tx`
        UPDATE owner_setup_invites SET consumed_at = now()
        WHERE tenant_id = ${validTenantId} AND email = ${email}
          AND consumed_at IS NULL AND expires_at <= now()
      `;
      await tx`
        UPDATE owner_setup_invites SET consumed_at = now()
        WHERE tenant_id = ${validTenantId} AND email = ${email} AND consumed_at IS NULL
      `;
      await tx`
        INSERT INTO owner_setup_invites (tenant_id, email, token_hash, expires_at, created_by)
        VALUES (${validTenantId}, ${email}, ${digest}, now() + interval '30 minutes', 'owner_setup_page')
      `;
      return "created" as const;
    });

    if (result === "tenant_missing") return NextResponse.json({ error: "ERP setup is incomplete." }, { status: 503 });
    if (result === "already_setup") return NextResponse.json({ error: "Owner setup has already been completed. Please sign in." }, { status: 409 });
    return NextResponse.json({ success: true, setupToken: inviteToken, expiresInMinutes: 30 }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Unable to generate the one-time invitation. Please try again." }, { status: 500 });
  }
}
