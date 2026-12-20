import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { writeAudit } from "@/lib/audit";

const cookieName = "siva_erp_session";
const sessionHours = 12;
const maxActiveSessionsPerUser = 10;

function secret() {
  const value = getServerEnv("SESSION_SECRET");
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  return new TextEncoder().encode(value);
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function createSession(user: { id: string; tenantId: string; role: string; passwordSetupRequired?: boolean }, metadata: { userAgent?: string | null; deviceLabel?: string | null } = {}) {
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionHours * 60 * 60 * 1000);
  const token = await new SignJWT({
    tenantId: user.tenantId,
    role: user.role,
    passwordSetupRequired: user.passwordSetupRequired === true,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setJti(sessionId)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());

  await db().begin(async tx => {
    await tx`INSERT INTO auth_sessions (id, tenant_id, user_id, token_hash, expires_at, user_agent, device_label)
      VALUES (${sessionId}, ${user.tenantId}, ${user.id}, ${await sha256(token)}, ${expiresAt}, ${metadata.userAgent || null}, ${metadata.deviceLabel || null})`;
    await writeAudit(tx, { tenantId: user.tenantId, actorUserId: user.id, actorRole: user.role, action: "auth.login", entityType: "session", entityId: sessionId, summary: "User signed in", afterData: { expiresAt: expiresAt.toISOString() }, userAgent: metadata.userAgent });
    await tx`WITH ranked AS (
      SELECT id, row_number() OVER (ORDER BY created_at DESC) AS position
      FROM auth_sessions
      WHERE tenant_id = ${user.tenantId} AND user_id = ${user.id}
        AND revoked_at IS NULL AND expires_at > now()
    )
    UPDATE auth_sessions s SET revoked_at = now(), revoke_reason = 'session_limit'
    FROM ranked r WHERE s.id = r.id AND r.position > ${maxActiveSessionsPerUser}`;
  });

  const jar = await cookies();
  jar.set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: sessionHours * 60 * 60,
  });
}

export async function currentSession(allowPasswordSetup = false, allowIdleExpiredForLogout = false) {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub || !payload.jti || typeof payload.tenantId !== "string" || typeof payload.role !== "string") return null;
    const passwordSetupRequired = payload.passwordSetupRequired === true;
    if (passwordSetupRequired && !allowPasswordSetup) return null;

    const tokenHash = await sha256(token);
    const rows = await db().unsafe(
      `SELECT s.id, s.last_seen_at, u.role,
         EXISTS (SELECT 1 FROM platform_admins pa WHERE pa.user_id = u.id AND pa.tenant_id = u.tenant_id) AS platform_admin
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
       WHERE s.id = $1 AND s.tenant_id = $2 AND s.user_id = $3
         AND s.token_hash = $4 AND s.revoked_at IS NULL
         AND s.expires_at > now()
         AND ($5::boolean OR s.last_seen_at > now() - interval '4 hours')
         AND u.active = true AND u.disabled_at IS NULL
       LIMIT 1`,
      [String(payload.jti), payload.tenantId, payload.sub, tokenHash, allowIdleExpiredForLogout]
    );
    if (!rows[0]) return null;

    const lastSeen = new Date(String(rows[0].last_seen_at)).getTime();
    if (!allowIdleExpiredForLogout && (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 5 * 60 * 1000)) {
      await db().unsafe("UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1 AND revoked_at IS NULL", [String(payload.jti)]);
    }

    const role = String(rows[0].role);
    return {
      userId: payload.sub,
      tenantId: payload.tenantId,
      role,
      platformAdmin: rows[0].platform_admin === true && ["owner", "admin"].includes(role),
      passwordSetupRequired,
      sessionId: String(payload.jti),
    };
  } catch {
    return null;
  }
}

export async function destroySession(userAgent?: string | null) {
  // Explicit logout is still audited after the 4-hour idle timeout, provided
  // the signed session remains within its 12-hour absolute lifetime.
  const session = await currentSession(true, true);
  if (session?.sessionId) {
    await db().begin(async tx => {
      await tx.unsafe("UPDATE auth_sessions SET revoked_at = now(), revoke_reason = 'user_logout' WHERE id = $1 AND revoked_at IS NULL", [session.sessionId]);
      await writeAudit(tx, { tenantId: session.tenantId, actorUserId: session.userId, actorRole: session.role, action: "auth.logout", entityType: "session", entityId: session.sessionId, summary: "User signed out", userAgent });
    });
  }
  const jar = await cookies();
  jar.set(cookieName, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
