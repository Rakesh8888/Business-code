import { NextResponse } from "next/server";
import { currentSession } from "@/lib/session";
import { NextRequest } from "next/server";

export function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function requireSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const candidate = origin || (referer ? (() => { try { return new URL(referer).origin; } catch { return ""; } })() : "");
  if (!candidate || candidate !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Request origin could not be verified." }, { status: 403 });
  }
  return null;
}

type SessionOptions = {
  allowMfaSetup?: boolean;
  allowPasswordSetup?: boolean;
  roles?: string[];
};

export async function requireSession(options: SessionOptions = {}) {
  const session = await currentSession(options.allowPasswordSetup === true);
  if (!session) return { session: null, response: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  if (session.mfaSetupRequired && !options.allowMfaSetup) {
    return {
      session: null,
      response: NextResponse.json(
        { error: "Owner/Admin MFA setup is required before using the ERP.", code: "MFA_SETUP_REQUIRED", redirectTo: "/security" },
        { status: 403 }
      ),
    };
  }
  if (options.roles && !options.roles.includes(session.role)) {
    return { session: null, response: NextResponse.json({ error: "Permission denied." }, { status: 403 }) };
  }
  return { session, response: null };
}

export function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  return NextResponse.json({ error: message }, { status: 400 });
}
