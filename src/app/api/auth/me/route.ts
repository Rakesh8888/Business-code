import { NextResponse } from "next/server";
import { currentSession } from "@/lib/session";
export async function GET() {
  const session = await currentSession(true);
  if (!session) return NextResponse.json({ user: null }, { status: 401 });
  if (session.passwordSetupRequired) return NextResponse.json({ user: null, passwordSetupRequired: true, role: session.role });
  return NextResponse.json({ user: { id: session.userId, role: session.role }, tenantId: session.tenantId });
}
