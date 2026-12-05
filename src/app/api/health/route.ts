import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export const runtime = "nodejs";
export async function GET() {
  try {
    await db()`SELECT 1`;
    return NextResponse.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Health check database connection failed:", error);
    return NextResponse.json({ status: "setup_required", database: "unavailable" }, { status: 503 });
  }
}
