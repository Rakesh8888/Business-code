import { NextRequest,NextResponse } from "next/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { requireSession,requireSameOrigin } from "@/lib/http";
import { verifyPasskeyRegistration } from "@/lib/passkeys";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const originError=requireSameOrigin(request); if(originError)return originError;
 const {session,response}=await requireSession(); if(response)return response;
 try{
  const body=await request.json();
  if(!body.response||typeof body.response!=="object")return NextResponse.json({error:"Invalid passkey response."},{status:400});
  const label=typeof body.label==="string"?body.label.trim():"This device";
  await verifyPasskeyRegistration({id:session!.userId,tenantId:session!.tenantId},body.response as RegistrationResponseJSON,label||"This device");
  return NextResponse.json({success:true},{headers:{"Cache-Control":"no-store, max-age=0"}});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Passkey registration failed."},{status:400,headers:{"Cache-Control":"no-store, max-age=0"}});}
}
