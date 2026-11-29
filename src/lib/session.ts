import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/server-env";
const cookieName = "siva_erp_session";
function secret() {
  const value = getServerEnv("SESSION_SECRET");
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters.");
  return new TextEncoder().encode(value);
}
export async function createSession(user: { id: string; tenantId: string; role: string; passwordSetupRequired?: boolean }) {
  const token = await new SignJWT({ tenantId: user.tenantId, role: user.role, passwordSetupRequired: user.passwordSetupRequired === true })
    .setProtectedHeader({ alg: "HS256" }).setSubject(user.id).setIssuedAt().setExpirationTime("12h").sign(secret());
  const jar = await cookies();
  jar.set(cookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
}
export async function currentSession(allowPasswordSetup = false) {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub || typeof payload.tenantId !== "string" || typeof payload.role !== "string") return null;
    const passwordSetupRequired = payload.passwordSetupRequired === true;
    if (passwordSetupRequired && !allowPasswordSetup) return null;
    return { userId: payload.sub, tenantId: payload.tenantId, role: payload.role, passwordSetupRequired };
  } catch { return null; }
}
export async function destroySession() {
  const jar = await cookies();
  jar.set(cookieName, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}
