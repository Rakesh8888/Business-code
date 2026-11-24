import { NextResponse } from "next/server";
export async function POST() {
  return NextResponse.json({ error: "Password and email login are disabled. Sign in using WhatsApp OTP." }, { status: 410 });
}
