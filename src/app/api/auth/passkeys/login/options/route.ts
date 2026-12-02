import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin } from "@/lib/http";
import { verifyTurnstile } from "@/lib/turnstile";
import { createAuthenticationOptions } from "@/lib/passkeys";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const originError=requireSameOrigin(request); if(originError)return originError;
 try{
  const body=await request.json();
  const captcha=await verifyTurnstile(body.captchaToken,request);
  if(!captcha.configured||!captcha.success)return NextResponse.json({error:"Security verification failed."},{status:403});
  const email=String(body.email??"").trim().toLowerCase();
  if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||email.length>254)return NextResponse.json({error:"Unable to start passkey sign-in."},{status:400});
  const tenantId=(await import("@/lib/server-env")).getServerEnv("DEFAULT_TENANT_ID");
  if(!tenantId)return NextResponse.json({error:"Sign-in unavailable."},{status:503});
  const rows=await db().unsafe("SELECT id,tenant_id FROM users WHERE tenant_id=$1 AND lower(email)=$2 AND active=true AND disabled_at IS NULL LIMIT 1",[tenantId,email]);
  if(!rows[0])return NextResponse.json({error:"Unable to start passkey sign-in."},{status:401});
  const options=await createAuthenticationOptions({id:String(rows[0].id),tenantId:String(rows[0].tenant_id)});
  return NextResponse.json({options,userId:String(rows[0].id)},{headers:{"Cache-Control":"no-store, max-age=0"}});
 }catch{return NextResponse.json({error:"Unable to start passkey sign-in."},{status:401});}
}
