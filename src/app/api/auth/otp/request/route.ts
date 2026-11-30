import { NextResponse } from "next/server";
export async function POST() {
  return NextResponse.json({ error: "SMS and WhatsApp OTP sign-in are paused. Use email and password." }, { status: 410 });
}
