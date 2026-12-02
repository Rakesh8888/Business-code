import { NextRequest,NextResponse } from "next/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { requireSameOrigin } from "@/lib/http";
import { createSession } from "@/lib/session";
import { setMfaChallenge } from "@/lib/mfa";
import { verifyPasskeyAuthentication } from "@/lib/passkeys";
export const runtime="nodejs";
async function isBlocked(userId:string){
 const rows=await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1",["passkey_login:"+userId]);
 return rows.length>0;
}
async function recordFailure(tenantId:string,userId:string,request:NextRequest){
 await db().unsafe(
  `INSERT INTO auth_rate_limits (scope_key,window_started_at,attempts,blocked_until,updated_at)
   VALUES ($1,date_trunc('hour',now())+floor(extract(minute from now())/15)::int*interval '15 minutes',1,NULL,now())
   ON CONFLICT (scope_key,window_started_at) DO UPDATE
   SET attempts=auth_rate_limits.attempts+1,
       blocked_until=CASE WHEN auth_rate_limits.attempts+1>=10 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,
       updated_at=now()`,
  ["passkey_login:"+userId]
 );
 await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,user_agent,details) VALUES ($1,$2,'passkey.login','failure',$3,$4::jsonb)",[tenantId,userId,request.headers.get("user-agent")||"",JSON.stringify({reason:"verification_failed"})]);
}
export async function POST(request:NextRequest){
 const originError=requireSameOrigin(request); if(originError)return originError;
 let tenantId="",userId="";
 try{
  const body=await request.json();
  userId=String(body.userId??"");
  if(!/^[0-9a-f-]{36}$/i.test(userId)||!body.response||typeof body.response!=="object")return NextResponse.json({error:"Passkey sign-in failed."},{status:400});
  tenantId=getServerEnv("DEFAULT_TENANT_ID")||"";
  if(!tenantId)return NextResponse.json({error:"Sign-in unavailable."},{status:503});
  if(await isBlocked(userId))return NextResponse.json({error:"Too many passkey attempts. Try again in 15 minutes."},{status:429});
  const rows=await db().unsafe("SELECT id,tenant_id,role,mfa_enabled,active,disabled_at FROM users WHERE id=$1 AND tenant_id=$2 LIMIT 1",[userId,tenantId]);
  const user=rows[0];
  if(!user||!user.active||user.disabled_at)return NextResponse.json({error:"Passkey sign-in failed."},{status:401});
  try{await verifyPasskeyAuthentication({id:String(user.id),tenantId:String(user.tenant_id)},body.response as AuthenticationResponseJSON);}
  catch{await recordFailure(String(user.tenant_id),String(user.id),request);return NextResponse.json({error:"Passkey sign-in failed."},{status:401});}
  const identity={id:String(user.id),tenantId:String(user.tenant_id),role:String(user.role)};
  if(["owner","admin"].includes(identity.role)){
   if(user.mfa_enabled!==true)return NextResponse.json({error:"Authenticator setup is required for this account."},{status:403});
   await setMfaChallenge(identity);
   return NextResponse.json({success:false,mfaRequired:true},{status:202,headers:{"Cache-Control":"no-store, max-age=0"}});
  }
  await createSession(identity,{userAgent:request.headers.get("user-agent"),deviceLabel:request.headers.get("user-agent")});
  return NextResponse.json({success:true,role:identity.role},{headers:{"Cache-Control":"no-store, max-age=0"}});
 }catch{return NextResponse.json({error:"Passkey sign-in failed. Try again."},{status:401,headers:{"Cache-Control":"no-store, max-age=0"}});}
}
