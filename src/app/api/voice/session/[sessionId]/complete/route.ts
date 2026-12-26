import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export async function POST(request:NextRequest,{params}:{params:Promise<{sessionId:string}>}) {
  const originError=requireSameOrigin(request);if(originError)return originError;
  const {session,response}=await requireSession();if(response)return response;
  const {sessionId}=await params;
  const rows=await db()`UPDATE voice_ai_sessions SET status='completed',ended_at=now(),
    reported_audio_seconds=LEAST(3600,GREATEST(0,EXTRACT(EPOCH FROM (now()-started_at))::int))
    WHERE id=${sessionId} AND tenant_id=${session!.tenantId} AND user_id=${session!.userId}
      AND status IN ('issued','connected') RETURNING id,reported_audio_seconds`;
  return NextResponse.json({success:true,recorded:rows.length>0,seconds:Number(rows[0]?.reported_audio_seconds||0)},{headers:{"Cache-Control":"no-store"}});
}
