import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function GET() {
  const {session,response}=await requireSession({roles:["owner","admin"]});
  if(response)return response;
  const rows=await db()`SELECT count(*)::int AS sessions,
    COALESCE(sum(reported_audio_seconds),0)::int AS recorded_seconds,
    count(*) FILTER (WHERE status='failed')::int AS failed_sessions,
    count(*) FILTER (WHERE status='completed')::int AS completed_sessions
    FROM voice_ai_sessions WHERE tenant_id=${session!.tenantId}
      AND created_at >= date_trunc('month',now())`;
  const limits=await db()`SELECT monthly_session_limit,access_mode,enabled FROM tenant_voice_ai_access WHERE tenant_id=${session!.tenantId} LIMIT 1`;
  return NextResponse.json({usage:rows[0],access:limits[0]||null},{headers:{"Cache-Control":"private,no-store",Vary:"Cookie"}});
}
