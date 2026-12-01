import { NextRequest } from "next/server";
import { getServerEnv } from "@/lib/server-env";

type TurnstileResult = { configured: boolean; success: boolean };

export async function verifyTurnstile(token: unknown, request: NextRequest, expectedAction = "login"): Promise<TurnstileResult> {
  const secret = getServerEnv("TURNSTILE_SECRET_KEY");
  if (!secret) return { configured: false, success: false };
  if (typeof token !== "string" || token.length < 1 || token.length > 2048) {
    return { configured: true, success: false };
  }

  try {
    const body = new URLSearchParams({ secret, response: token });
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) body.set("remoteip", ip);
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store"
    });
    if (!response.ok) return { configured: true, success: false };
    const result = await response.json() as { success?: boolean; action?: string };
    return { configured: true, success: result.success === true && result.action === expectedAction };
  } catch {
    return { configured: true, success: false };
  }
}
