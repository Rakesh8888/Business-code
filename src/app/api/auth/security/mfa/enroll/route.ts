import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/http";
import { encryptTotpSecret, newTotpSecret } from "@/lib/mfa";
export const runtime="nodejs";
export async function GET() {\n  const {session,response}=await requireSession(); if(response) return response;\n  const rows=await db().unsafe("SELECT mfa_enabled AS enabled, mfa_enrolled_at AS \"enrolledAt\" FROM users WHERE id=$1 AND tenant_id=$2",[session!.userId,session!.tenantId]);\n  const recovery=await db().unsafe("SELECT count(*)::int AS remaining FROM auth_recovery_codes WHERE tenant_id=$1 AND user_id=$2 AND used_at IS NULL",[session!.tenantId,session!.userId]);\n  return NextResponse.json({enabled:rows[0]?.enabled===true,enrolledAt:rows[0]?.enrolledAt??null,recoveryCodesRemaining:Number(recovery[0]?.remaining??0)});\n}\nexport async function POST() {
  const {session,response}=await requireSession(); if(response) return response;
  if(session!.role!=="owner" && session!.role!=="admin") return NextResponse.json({error:"Only Owner/Admin can configure MFA."},{status:403});
  try {
    const secret=newTotpSecret();
    const encrypted=encryptTotpSecret(secret);
    await db().unsafe("UPDATE users SET totp_secret_encrypted=$1, mfa_enabled=false, mfa_enrolled_at=NULL WHERE id=$2 AND tenant_id=$3",[encrypted,session!.userId,session!.tenantId]);
    const issuer="Siva Billing ERP";
    const account=encodeURIComponent("Siva Billing ERP:"+session!.userId);
    const uri="otpauth://totp/"+account+"?secret="+secret+"&issuer="+encodeURIComponent(issuer)+"&algorithm=SHA1&digits=6&period=30";
    await db().unsafe("INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome) VALUES ($1,$2,'mfa.enrollment_started','info')",[session!.tenantId,session!.userId]);
    return NextResponse.json({secret,otpauthUri:uri,manualEntryRequired:true});
  } catch { return NextResponse.json({error:"MFA encryption is not configured. Ask the administrator to set SECURITY_ENCRYPTION_KEY."},{status:503}); }
}
