import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession,requireSameOrigin } from "@/lib/http";
import { verifyPassword } from "@/lib/password";
import { createRegistrationOptions } from "@/lib/passkeys";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const originError=requireSameOrigin(request); if(originError)return originError;
 const {session,response}=await requireSession(); if(response)return response;
 try{
  const body=await request.json();
  const currentPassword=typeof body.currentPassword==="string"?body.currentPassword:"";
  const rows=await db().unsafe("SELECT email,full_name AS name,password_hash FROM users WHERE id=$1 AND tenant_id=$2 AND active=true LIMIT 1",[session!.userId,session!.tenantId]);
  if(!rows[0]||!currentPassword||!(await verifyPassword(currentPassword,String(rows[0].password_hash)))){
   await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details) VALUES ($1,$2,'passkey.register','failure',$3::jsonb)",[session!.tenantId,session!.userId,JSON.stringify({reason:"reauthentication_failed"})]);
   return NextResponse.json({error:"Current password is incorrect."},{status:403});
  }
  const options=await createRegistrationOptions({id:session!.userId,tenantId:session!.tenantId,email:String(rows[0].email),name:String(rows[0].name)});
  return NextResponse.json(options,{headers:{"Cache-Control":"no-store, max-age=0"}});
 }catch{return NextResponse.json({error:"Passkey setup is unavailable. Check server configuration."},{status:503});}
}
