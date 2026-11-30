import { NextResponse } from "next/server";
export async function POST() {
  return NextResponse.json({ error: "Password setup is managed by the owner. Contact the owner/admin." }, { status: 410 });
}
