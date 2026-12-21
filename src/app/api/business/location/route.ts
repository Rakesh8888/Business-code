import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  const { session, response } = await requireSession();
  if (response) return response;
  const rows = await db()`SELECT address FROM tenants WHERE id = ${session!.tenantId} LIMIT 1`;
  const city = typeof rows[0]?.address === "string" ? rows[0].address.trim().slice(0, 80) : "";
  return NextResponse.json(
    { city: city || null },
    { headers: { "Cache-Control": "no-store, max-age=0" } }
  );
}
