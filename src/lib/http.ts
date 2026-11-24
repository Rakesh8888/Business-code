import { NextResponse } from "next/server";
import { currentSession } from "@/lib/session";
export async function requireSession() {
  const session = await currentSession();
  if (!session) return { session: null, response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  return { session, response: null };
}
export function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  return NextResponse.json({ error: message }, { status: 400 });
}
