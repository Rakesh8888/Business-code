import { NextRequest,NextResponse } from "next/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";
import { requireSameOrigin } from "@/lib/http";
import { createSession } from "@/lib/session";
import { setMfaChallenge } from "@/lib/mfa";
import { verifyPasskeyAuthentication } from "@/lib/passkeys";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const originError=requireSameOrigin(request); if(originError)return originError;
 try{
  const body=await request.json();
  const userId=String(body.userId??"");
  if(!/^[0-9a-f-]{36}$/i.test(userId)||!body.response||typeof body.response!=="object")return NextResponse.json({error:"Passkey sign-in failed."},{status:400});
  const tenantId=getServerEnv("DEFAULT_TENANT_ID");
  if(!tenantId)return NextResponse.json({error:"Sign-in unavailable."},{status:503});
  const rows=await db().unsafe("SELECT id,tenant_id,role,mfa_enabled,active,disabled_at FROM users WHERE id=$1 AND tenant_id=$2 LIMIT 1",[userId,tenantId]);
  const user=rows[0];
  if(!user||!user.active||user.disabled_at)return NextResponse.json({error:"Passkey sign-in failed."},{status:401});
  await verifyPasskeyAuthentication({id:String(user.id),tenantId:String(user.tenant_id)},body.response as AuthenticationResponseJSON);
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
