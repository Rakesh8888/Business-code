// Run once after applying the SQL migration and setting DATABASE_URL + DEFAULT_TENANT_ID.
// Usage: OWNER_EMAIL=... OWNER_NAME=... OWNER_PASSWORD=... node scripts/create-owner.mjs
import postgres from "postgres";
import { webcrypto } from "node:crypto";
globalThis.crypto ??= webcrypto;
const sql=postgres(process.env.DATABASE_URL,{max:1,prepare:false});
const email=String(process.env.OWNER_EMAIL||"").trim().toLowerCase();
const name=String(process.env.OWNER_NAME||"").trim();
const password=String(process.env.OWNER_PASSWORD||"");
const tenant=String(process.env.DEFAULT_TENANT_ID||"");
if(!email||!name||password.length<10||!tenant){console.error("Set OWNER_EMAIL, OWNER_NAME, OWNER_PASSWORD (10+ chars), DEFAULT_TENANT_ID.");process.exit(1);}
const salt=crypto.getRandomValues(new Uint8Array(16));
const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
const bits=new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:210000},key,256));
const b64=a=>Buffer.from(a).toString("base64");
const hash=`pbkdf2-sha256:210000:${b64(salt)}:${b64(bits)}`;
try{
 await sql`INSERT INTO users(tenant_id,email,full_name,password_hash,role) VALUES(${tenant},${email},${name},${hash},'owner') ON CONFLICT(tenant_id,email) DO NOTHING`;
 console.log("Owner account created or already exists.");
}finally{await sql.end();}
