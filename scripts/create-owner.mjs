// Run once after migrations 001-003 and setting DATABASE_URL + DEFAULT_TENANT_ID.
// Usage: OWNER_PHONE=+919876543210 OWNER_NAME="Owner Name" [OWNER_EMAIL=optional] node scripts/create-owner.mjs
import postgres from "postgres";
const sql=postgres(process.env.DATABASE_URL,{max:1,prepare:false});
const phone=String(process.env.OWNER_PHONE||"").trim().replace(/[\\s()-]/g,"");
const email=String(process.env.OWNER_EMAIL||"").trim().toLowerCase()||null;
const name=String(process.env.OWNER_NAME||"").trim();
const tenant=String(process.env.DEFAULT_TENANT_ID||"");
if(!/^\\+[1-9]\\d{7,14}$/.test(phone)||!name||!tenant){console.error("Set OWNER_PHONE in E.164 format, OWNER_NAME and DEFAULT_TENANT_ID. OWNER_EMAIL is optional.");process.exit(1);}
try{
 await sql`INSERT INTO users(tenant_id,phone,email,full_name,role,active) VALUES(${tenant},${phone},${email},${name},'owner',true) ON CONFLICT DO NOTHING`;
 console.log("Owner account created or already exists. Sign in using WhatsApp OTP.");
}finally{await sql.end();}
