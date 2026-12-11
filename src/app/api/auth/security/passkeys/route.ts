import { NextResponse } from "next/server";
export const runtime = "nodejs";
const disabled = () => NextResponse.json({ error: "Authenticator and passkey sign-in are disabled. Use the configured SMS OTP or email/password login." }, { status: 410, headers: { "Cache-Control": "no-store" } });
export async function GET() { return disabled(); }
export async function POST() { return disabled(); }
export async function DELETE() { return disabled(); }
