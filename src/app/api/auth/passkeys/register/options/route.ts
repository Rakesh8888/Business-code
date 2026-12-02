import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession,requireSameOrigin } from "@/lib/http";
import { createRegistrationOptions } from "@/lib/passkeys";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const originError=requireSameOrigin(request); if(originError)return originError;
 const {session,response}=await requireSession(); if(response)return response;
 try{
  const rows=await db().unsafe("SELECT email,COALESCE(full_name,email) AS name FROM users WHERE id=$1 AND tenant_id=$2 AND active=true LIMIT 1",[session!.userId,session!.tenantId]);
  if(!rows[0])return NextResponse.json({error:"Account unavailable."},{status:403});
  const options=await createRegistrationOptions({id:session!.userId,tenantId:session!.tenantId,email:String(rows[0].email),name:String(rows[0].name)});
  return NextResponse.json(options,{headers:{"Cache-Control":"no-store, max-age=0"}});
 }catch{return NextResponse.json({error:"Passkey setup is unavailable. Check server configuration."},{status:503});}
}
