import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession } from "@/lib/session";
import { clearMfaChallenge, decryptTotpSecret, getMfaChallenge, recoveryCodeHash, verifyTotp, consumeMfaChallenge } from "@/lib/mfa";
export const runtime="nodejs";
export async function POST(request:NextRequest) {
 try {
  const challenge=await getMfaChallenge();
  if(!challenge) return NextResponse.json({error:"MFA login challenge expired. Sign in again."},{status:401});
  const body=await request.json(); const code=String(body.code??"").trim();
  const rows=await db().unsafe("SELECT u.totp_secret_encrypted,u.mfa_enabled,u.active,s.role FROM users u JOIN (SELECT role FROM users WHERE id=$1 AND tenant_id=$2) s ON true WHERE u.id=$1 AND u.tenant_id=$2 LIMIT 1",[challenge.userId,challenge.tenantId]);
  const user=rows[0];
  if(!user||!user.active||!user.mfa_enabled||!user.totp_secret_encrypted) return NextResponse.json({error:"MFA is not active for this account."},{status:403});
  let valid=false;
  try { valid=verifyTotp(decryptTotpSecret(String(user.totp_secret_encrypted)),code); } catch {}
  if(!valid && /^[A-Fa-f0-9]{4}(?:-[A-Fa-f0-9]{4}){3}$/.test(code)) {
   const hash=recoveryCodeHash(code);
   const used=await db().unsafe("UPDATE auth_recovery_codes SET used_at=now() WHERE tenant_id=$1 AND user_id=$2 AND code_hash=$3 AND used_at IS NULL RETURNING id",[challenge.tenantId,challenge.userId,hash]);
   valid=used.length>0;
  }
  if(!valid) {
   await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,user_agent) VALUES ($1,$2,'login.mfa','failure',$3)",[challenge.tenantId,challenge.userId,request.headers.get("user-agent")||""]);
   return NextResponse.json({error:"Authenticator or recovery code is invalid."},{status:401});
  }
  const consumed = await consumeMfaChallenge(challenge.challengeId);\n  if (!consumed) return NextResponse.json({error:"This MFA challenge has already been used. Sign in again."},{status:409});\n  await clearMfaChallenge();
  await createSession({id:challenge.userId,tenantId:challenge.tenantId,role:challenge.role},{userAgent:request.headers.get("user-agent"),deviceLabel:request.headers.get("user-agent")});
  await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,user_agent) VALUES ($1,$2,'login.mfa','success',$3)",[challenge.tenantId,challenge.userId,request.headers.get("user-agent")||""]);
  return NextResponse.json({success:true,role:challenge.role});
 } catch { return NextResponse.json({error:"MFA verification failed. Please try again."},{status:500}); }
}
