import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import type { RegistrationResponseJSON, AuthenticationResponseJSON } from "@simplewebauthn/server";
import { db } from "@/lib/db";
import { getServerEnv } from "@/lib/server-env";

export function passkeyConfig() {
  const rpID = getServerEnv("PASSKEY_RP_ID");
  const origin = getServerEnv("PASSKEY_ORIGIN");
  if (!rpID || !origin) throw new Error("Passkeys are not configured. Set PASSKEY_RP_ID and PASSKEY_ORIGIN.");
  const parsed = new URL(origin);
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") throw new Error("Passkey origin must use HTTPS.");
  if (parsed.hostname !== rpID && !parsed.hostname.endsWith("." + rpID)) throw new Error("Passkey origin does not match the RP ID.");
  return { rpID, origin, rpName: "Siva Billing ERP" };
}

async function saveChallenge(user: {id:string;tenantId:string}, purpose:"registration"|"authentication", challenge:string) {
  await db().unsafe(
    "DELETE FROM auth_passkey_challenges WHERE expires_at < now() OR consumed_at IS NOT NULL"
  );
  await db().unsafe(
    "INSERT INTO auth_passkey_challenges (tenant_id,user_id,purpose,challenge,expires_at) VALUES ($1,$2,$3,$4,now()+interval '5 minutes')",
    [user.tenantId,user.id,purpose,challenge]
  );
}

async function takeChallenge(user: {id:string;tenantId:string}, purpose:"registration"|"authentication") {
  return db().begin(async tx => {
    const rows = await tx`
      UPDATE auth_passkey_challenges
      SET consumed_at = now()
      WHERE id = (
        SELECT id FROM auth_passkey_challenges
        WHERE tenant_id = ${user.tenantId} AND user_id = ${user.id}
          AND purpose = ${purpose} AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE
      )
      RETURNING challenge
    `;
    return rows[0]?.challenge ? String(rows[0].challenge) : null;
  });
}

export async function createRegistrationOptions(user: {id:string;tenantId:string;email:string;name?:string}) {
  const {rpID,rpName}=passkeyConfig();
  const existing=await db().unsafe(
    "SELECT credential_id,transports FROM auth_passkeys WHERE tenant_id=$1 AND user_id=$2 AND revoked_at IS NULL",
    [user.tenantId,user.id]
  );
  const options=await generateRegistrationOptions({
    rpName,rpID,userName:user.email,userDisplayName:user.name || user.email,
    userID:new Uint8Array(Buffer.from(user.id,"utf8")),
    attestationType:"none",
    excludeCredentials:existing.map(row=>({id:String(row.credential_id),transports:Array.isArray(row.transports)?row.transports:[]})),
    authenticatorSelection:{residentKey:"required",userVerification:"required"},
    supportedAlgorithmIDs:[-7,-257],
  });
  await saveChallenge(user,"registration",options.challenge);
  return options;
}

export async function verifyPasskeyRegistration(user:{id:string;tenantId:string}, response:RegistrationResponseJSON, label:string) {
  const {rpID,origin}=passkeyConfig();
  const challenge=await takeChallenge(user,"registration");
  if(!challenge) throw new Error("Passkey setup expired. Start again.");
  const result=await verifyRegistrationResponse({response,expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});
  if(!result.verified || !result.registrationInfo) throw new Error("Passkey verification failed.");
  const info=result.registrationInfo;
  await db().unsafe(
    `INSERT INTO auth_passkeys
      (tenant_id,user_id,credential_id,public_key,sign_count,transports,device_type,backed_up,label)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [user.tenantId,user.id,info.credential.id,Buffer.from(info.credential.publicKey).toString("base64"),info.credential.counter,info.credential.transports || [],info.credentialDeviceType,info.credentialBackedUp,label.slice(0,80)]
  );
  await db().unsafe(
    "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details) VALUES ($1,$2,'passkey.register','success',$3::jsonb)",
    [user.tenantId,user.id,JSON.stringify({label:label.slice(0,80)})]
  );
}

export async function createAuthenticationOptions(user:{id:string;tenantId:string}) {
  const {rpID}=passkeyConfig();
  const credentials=await db().unsafe(
    "SELECT credential_id,transports FROM auth_passkeys WHERE tenant_id=$1 AND user_id=$2 AND revoked_at IS NULL",
    [user.tenantId,user.id]
  );
  if(!credentials.length) throw new Error("No passkey is registered for this account.");
  const options=await generateAuthenticationOptions({
    rpID,allowCredentials:credentials.map(row=>({id:String(row.credential_id),transports:Array.isArray(row.transports)?row.transports:[]})),
    userVerification:"required",
  });
  await saveChallenge(user,"authentication",options.challenge);
  return options;
}

export async function verifyPasskeyAuthentication(user:{id:string;tenantId:string},response:AuthenticationResponseJSON) {
  const {rpID,origin}=passkeyConfig();
  const challenge=await takeChallenge(user,"authentication");
  if(!challenge) throw new Error("Passkey sign-in expired. Start again.");
  const rows=await db().unsafe(
    "SELECT id,credential_id,public_key,sign_count,transports FROM auth_passkeys WHERE tenant_id=$1 AND user_id=$2 AND credential_id=$3 AND revoked_at IS NULL LIMIT 1",
    [user.tenantId,user.id,response.id]
  );
  const row=rows[0];
  if(!row) throw new Error("Passkey is not registered for this account.");
  const result=await verifyAuthenticationResponse({
    response,expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,
    credential:{id:String(row.credential_id),publicKey:Buffer.from(String(row.public_key),"base64"),counter:Number(row.sign_count),transports:Array.isArray(row.transports)?row.transports:[]},
  });
  if(!result.verified) throw new Error("Passkey verification failed.");
  const previousCounter = Number(row.sign_count);
  const updated = await db().unsafe(
    `UPDATE auth_passkeys
     SET sign_count=$1,last_used_at=now()
     WHERE id=$2 AND tenant_id=$3 AND user_id=$4 AND sign_count=$5
     RETURNING id`,
    [result.authenticationInfo.newCounter,String(row.id),user.tenantId,user.id,previousCounter]
  );
  // A non-zero authenticator counter must advance atomically. This rejects a
  // concurrent replay where two requests verified against the same old counter.
  if (previousCounter > 0 && updated.length !== 1) {
    throw new Error("Passkey counter changed during verification. Sign in again.");
  }
  await db().unsafe(
    "INSERT INTO auth_security_events (tenant_id,user_id,event_type,outcome,details) VALUES ($1,$2,'passkey.login','success',$3::jsonb)",
    [user.tenantId,user.id,JSON.stringify({credentialId:String(row.credential_id).slice(0,20)})]
  );
}
