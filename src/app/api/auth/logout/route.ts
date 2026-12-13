import { NextRequest, NextResponse } from "next/server";
import { requireSameOrigin } from "@/lib/http";
import { destroySession } from "@/lib/session";
export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  await destroySession(request.headers.get("user-agent"));
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
