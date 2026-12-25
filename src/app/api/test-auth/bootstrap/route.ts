import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { createSession } from "@/lib/session";

export const runtime = "nodejs";

const testWorkerHost = "siva-billing-erp-test.sivaramtotti.workers.dev";
const allowedRoles = ["owner", "admin", "manager", "cashier"] as const;

export async function POST(request: NextRequest) {
  // This endpoint is deliberately unavailable on Vercel, production Workers,
  // local development, and every hostname except the isolated TEST Worker.
  if (request.nextUrl.protocol !== "https:" || request.nextUrl.hostname !== testWorkerHost) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const configuredSecret = getServerEnv("TEST_AUTH_BOOTSTRAP_SECRET");
  const suppliedSecret = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!configuredSecret || configuredSecret.length < 32 || !suppliedSecret) {
    return NextResponse.json({ error: "Test authentication bootstrap is not configured." }, { status: 503 });
  }
  const expected = Buffer.from(configuredSecret);
  const supplied = Buffer.from(suppliedSecret);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const body = await request.json();
    const role = String(body.role ?? "").toLowerCase();
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!allowedRoles.includes(role as typeof allowedRoles[number]) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return NextResponse.json({ error: "Invalid test identity." }, { status: 400 });
    }

    const defaultTenantId = getServerEnv("DEFAULT_TENANT_ID");
    const primaryTestTenantId = getServerEnv("TEST_AUTH_TENANT_ID");
    const allowedTestTenantIds = String(getServerEnv("TEST_AUTH_TENANT_IDS") || primaryTestTenantId || "")
      .split(",").map(value => value.trim()).filter(Boolean);
    if (!defaultTenantId || !primaryTestTenantId || primaryTestTenantId !== defaultTenantId ||
        !allowedTestTenantIds.includes(defaultTenantId)) {
      return NextResponse.json({ error: "Dedicated isolated TEST tenant is not configured." }, { status: 503 });
    }
    const requestedTenantId = String(body.tenantId ?? defaultTenantId).trim();
    if (!allowedTestTenantIds.includes(requestedTenantId)) {
      return NextResponse.json({ error: "Tenant is not in the isolated TEST allowlist." }, { status: 404 });
    }

    const users = await db().unsafe(
      `SELECT id, tenant_id, role
       FROM users
       WHERE tenant_id = $1 AND lower(email) = $2 AND role = $3
         AND active = true AND disabled_at IS NULL
       LIMIT 2`,
      [requestedTenantId, email, role]
    );
    if (users.length !== 1) {
      return NextResponse.json({ error: "Dedicated active test account was not found for the requested role." }, { status: 404 });
    }

    const user = users[0];
    await createSession({
      id: String(user.id),
      tenantId: String(user.tenant_id),
      role: String(user.role),
    }, { userAgent: "Siva ERP isolated CI test bootstrap", deviceLabel: "GitHub Actions TEST" });

    return NextResponse.json({ success: true, role }, {
      headers: { "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache" },
    });
  } catch {
    return NextResponse.json({ error: "Test session bootstrap failed." }, { status: 500 });
  }
}
