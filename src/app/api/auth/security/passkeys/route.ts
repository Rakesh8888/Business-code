import {NextRequest,NextResponse} from "next/server";
import {db} from "@/lib/db";
import {requireSession,requireSameOrigin} from "@/lib/http";
export const runtime="nodejs";
export async function GET(){
 // Security Center must remain accessible while an Owner/Admin is enrolling MFA.
 // Passkey creation and deletion remain blocked until MFA is enabled.
 const {session,response}=await requireSession({allowMfaSetup:true});if(response)return response;
 const rows=await db().unsafe("SELECT id,label,device_type AS \"deviceType\",backed_up AS \"backedUp\",created_at AS \"createdAt\",last_used_at AS \"lastUsedAt\" FROM auth_passkeys WHERE tenant_id=$1 AND user_id=$2 AND revoked_at IS NULL ORDER BY created_at DESC",[session!.tenantId,session!.userId]);
 return NextResponse.json({passkeys:rows},{headers:{"Cache-Control":"no-store, max-age=0"}});
}
export async function DELETE(request:NextRequest){
 const originError=requireSameOrigin(request);if(originError)return originError;
 const {session,response}=await requireSession();if(response)return response;
 const body=await request.json().catch(()=>({}));const id=String(body.id??"");
 if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"Select a valid passkey."},{status:400});
 const rows=await db().unsafe("UPDATE auth_passkeys SET revoked_at=now() WHERE id=$1 AND tenant_id=$2 AND user_id=$3 AND revoked_at IS NULL RETURNING id",[id,session!.tenantId,session!.userId]);
 if(!rows.length)return NextResponse.json({error:"Passkey not found."},{status:404});
 await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES ($1,$2,'passkey.revoke','success')",[session!.tenantId,session!.userId]);
 return NextResponse.json({success:true},{headers:{"Cache-Control":"no-store, max-age=0"}});
}
