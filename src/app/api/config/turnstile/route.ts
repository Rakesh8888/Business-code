import { NextResponse } from "next/server";
import { getServerEnv } from "@/lib/server-env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { siteKey: getServerEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY") ?? "" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
