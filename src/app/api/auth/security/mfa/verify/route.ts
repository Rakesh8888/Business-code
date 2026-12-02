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
  const rateScope="mfa_enroll_verify:"+session!.userId;
  const blocked=await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1",[rateScope]);
  if(blocked.length)return NextResponse.json({error:"Too many incorrect authenticator codes. Try again in 15 minutes."},{status:429});
  if(!verifyTotp(secret,code)){
   await db().unsafe(`INSERT INTO auth_rate_limits(scope_key,window_started_at,attempts,blocked_until,updated_at)
    VALUES($1,date_trunc('hour',now())+floor(extract(minute from now())/15)::int*interval '15 minutes',1,NULL,now())
    ON CONFLICT(scope_key,window_started_at) DO UPDATE SET attempts=auth_rate_limits.attempts+1,
    blocked_until=CASE WHEN auth_rate_limits.attempts+1>=5 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,updated_at=now()`,[rateScope]);
   const lock=await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1",[rateScope]);
   return NextResponse.json({error:lock.length?"Too many incorrect authenticator codes. Try again in 15 minutes.":"Authenticator code is invalid or expired."},{status:lock.length?429:400});
  }
  await db().unsafe("DELETE FROM auth_rate_limits WHERE scope_key=$1",[rateScope]);
  const codes=newRecoveryCodes();
  await db().begin(async tx=>{
   await tx`DELETE FROM auth_recovery_codes WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId}`;
   for(const value of codes) await tx`INSERT INTO auth_recovery_codes (tenant_id,user_id,code_hash) VALUES (${session!.tenantId},${session!.userId},${recoveryCodeHash(value)})`;
   await tx`UPDATE users SET mfa_enabled=true,mfa_enrolled_at=now() WHERE id=${session!.userId} AND tenant_id=${session!.tenantId}`;
   await tx`UPDATE auth_sessions SET revoked_at=now(),revoke_reason='mfa_enabled' WHERE tenant_id=${session!.tenantId} AND user_id=${session!.userId} AND id<>${session!.sessionId} AND revoked_at IS NULL`;
   await tx`INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES (${session!.tenantId},${session!.userId},'mfa.enabled','success')`;
  });
  return NextResponse.json({success:true,recoveryCodes:codes,warning:"Save these recovery codes now. They will not be shown again."},{headers:{"Cache-Control":"no-store, max-age=0"}});
 } catch { return NextResponse.json({error:"Could not verify MFA. Check SECURITY_ENCRYPTION_KEY and try again."},{status:503}); }
}
