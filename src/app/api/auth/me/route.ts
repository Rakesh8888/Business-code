import { NextResponse } from "next/server";
import { currentSession } from "@/lib/session";
export async function GET() {
  const session = await currentSession(true);
  if (!session) return NextResponse.json({ user: null }, { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } });
  if (session.passwordSetupRequired) return NextResponse.json({ user: null, passwordSetupRequired: true, role: session.role }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  return NextResponse.json({ user: { id: session.userId, role: session.role, platformAdmin: session.platformAdmin }, tenantId: session.tenantId }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
