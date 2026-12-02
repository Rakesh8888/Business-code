import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSameOrigin } from "@/lib/http";
import { createSession } from "@/lib/session";
import { clearMfaChallenge, decryptTotpSecret, getMfaChallenge, recoveryCodeHash, verifyTotp, consumeMfaChallenge } from "@/lib/mfa";
export const runtime="nodejs";
export async function POST(request:NextRequest) {
 const originError = requireSameOrigin(request);
 if (originError) return originError;
 try {
  const challenge=await getMfaChallenge();
  if(!challenge) return NextResponse.json({error:"MFA login challenge expired. Sign in again."},{status:401});
  const body=await request.json(); const code=String(body.code??"").trim();
  const rows=await db().unsafe("SELECT totp_secret_encrypted,mfa_enabled,active,role FROM users WHERE id=$1 AND tenant_id=$2 LIMIT 1",[challenge.userId,challenge.tenantId]);
  const user=rows[0];
  if(!user||!user.active||!user.mfa_enabled||!user.totp_secret_encrypted) return NextResponse.json({error:"MFA is not active for this account."},{status:403});
  const scope = "mfa_attempts:" + challenge.userId;
  const activeLock = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1",[scope]);
  if(activeLock.length) return NextResponse.json({error:"Too many incorrect authenticator codes. Try again in 15 minutes."},{status:429});
  let valid=false;
  try { valid=verifyTotp(decryptTotpSecret(String(user.totp_secret_encrypted)),code); } catch {}
  if(!valid && /^[A-Fa-f0-9]{4}(?:-[A-Fa-f0-9]{4}){3}$/.test(code)) {
   const hash=recoveryCodeHash(code);
   const used=await db().unsafe("UPDATE auth_recovery_codes SET used_at=now() WHERE tenant_id=$1 AND user_id=$2 AND code_hash=$3 AND used_at IS NULL RETURNING id",[challenge.tenantId,challenge.userId,hash]);
   valid=used.length>0;
  }
  if(!valid) {
   await db().unsafe(
    `INSERT INTO auth_rate_limits (scope_key,window_started_at,attempts,blocked_until,updated_at)
     VALUES ($1,date_trunc('hour',now()) + floor(extract(minute from now())/15)::int*interval '15 minutes',1,NULL,now())
     ON CONFLICT (scope_key,window_started_at) DO UPDATE
     SET attempts=auth_rate_limits.attempts+1,
         blocked_until=CASE WHEN auth_rate_limits.attempts+1>=10 THEN now()+interval '15 minutes' ELSE auth_rate_limits.blocked_until END,
         updated_at=now()`,
    [scope]
   );
   await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,user_agent) VALUES ($1,$2,'login.mfa','failure',$3)",[challenge.tenantId,challenge.userId,request.headers.get("user-agent")||""]);
   const lock = await db().unsafe("SELECT blocked_until FROM auth_rate_limits WHERE scope_key=$1 AND blocked_until>now() ORDER BY updated_at DESC LIMIT 1",[scope]);
   if(lock.length) {
    await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,user_agent,details) VALUES ($1,$2,'login.suspicious','blocked',$3,$4::jsonb)",[challenge.tenantId,challenge.userId,request.headers.get("user-agent")||"",JSON.stringify({method:"totp",reason:"repeated_failed_attempts"})]);
    return NextResponse.json({error:"Too many incorrect authenticator codes. Try again in 15 minutes."},{status:429});
   }
   return NextResponse.json({error:"Authenticator or recovery code is invalid."},{status:401});
  }
  const consumed = await consumeMfaChallenge(challenge.challengeId);
  if (!consumed) return NextResponse.json({error:"This MFA challenge has already been used. Sign in again."},{status:409});
  await clearMfaChallenge();
  await createSession({id:challenge.userId,tenantId:challenge.tenantId,role:challenge.role},{userAgent:request.headers.get("user-agent"),deviceLabel:request.headers.get("user-agent")});
  await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,user_agent) VALUES ($1,$2,'login.mfa','success',$3)",[challenge.tenantId,challenge.userId,request.headers.get("user-agent")||""]);
  return NextResponse.json({success:true,role:challenge.role},{headers:{"Cache-Control":"no-store, max-age=0"}});
 } catch { return NextResponse.json({error:"MFA verification failed. Please try again."},{status:500}); }
}
