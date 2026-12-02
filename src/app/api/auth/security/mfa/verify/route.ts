import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireSameOrigin } from "@/lib/http";
import { decryptTotpSecret, newRecoveryCodes, recoveryCodeHash, verifyTotp } from "@/lib/mfa";
export const runtime="nodejs";
export async function POST(request:NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
 const {session,response}=await requireSession({ allowMfaSetup: true }); if(response) return response;
 try {
  const body=await request.json(); const code=String(body.code??"");
  const rows=await db().unsafe("SELECT totp_secret_encrypted FROM users WHERE id=$1 AND tenant_id=$2 AND active=true",[session!.userId,session!.tenantId]);
  if(!rows[0]?.totp_secret_encrypted) return NextResponse.json({error:"Start authenticator setup first."},{status:409});
  const secret=decryptTotpSecret(String(rows[0].totp_secret_encrypted));
  if(!verifyTotp(secret,code)) return NextResponse.json({error:"Authenticator code is invalid or expired."},{status:400});
  const codes=newRecoveryCodes();
  await db().begin(async tx=>{
   await tx`DELETE FROM auth_recovery_codes WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId}`;
   for(const value of codes) await tx`INSERT INTO auth_recovery_codes (tenant_id,user_id,code_hash) VALUES (${session!.tenantId},${session!.userId},${recoveryCodeHash(value)})`;
   await tx`UPDATE users SET mfa_enabled=true,mfa_enrolled_at=now() WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
   await tx`UPDATE auth_sessions SET revoked_at=now(),revoke_reason='mfa_enabled' WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId} AND id<>${session!.sessionId} AND revoked_at IS NULL`;
   await tx`INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES (${session!.tenantId},${session!.userId},'mfa.enabled','success')`;
  });
  return NextResponse.json({success:true,recoveryCodes:codes,warning:"Save these recovery codes now. They will not be shown again."});
 } catch { return NextResponse.json({error:"Could not verify MFA. Check SECURITY_ENCRYPTION_KEY and try again."},{status:503}); }
}
