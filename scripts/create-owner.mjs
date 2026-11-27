// Run once after migrations 001-003 and setting DATABASE_URL + DEFAULT_TENANT_ID.
// Usage: OWNER_PHONE=+919876543210 OWNER_NAME="Owner Name" [OWNER_EMAIL=optional] node scripts/create-owner.mjs
import postgres from "postgres";

const databaseUrl = process.env.DATABASE_URL;
const phone = String(process.env.OWNER_PHONE || "").trim().replace(/[\s()-]/g, "");
const email = String(process.env.OWNER_EMAIL || "").trim().toLowerCase() || null;
const name = String(process.env.OWNER_NAME || "").trim();
const tenant = String(process.env.DEFAULT_TENANT_ID || "").trim();

if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}
if (!/^\+[1-9]\d{7,14}$/.test(phone) || !name || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenant)) {
  console.error("Set OWNER_PHONE in international format, OWNER_NAME and a valid DEFAULT_TENANT_ID UUID. OWNER_EMAIL is optional.");
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1, prepare: false });
try {
  const inserted = await sql`
    INSERT INTO users(tenant_id, phone, email, full_name, role, active)
    VALUES(${tenant}, ${phone}, ${email}, ${name}, 'owner', true)
    ON CONFLICT DO NOTHING
    RETURNING id
  `;
  if (inserted.length) console.log("Owner account created. Sign in using WhatsApp OTP.");
  else console.log("No account was created because this tenant/email/mobile combination already exists.");
} finally {
  await sql.end();
}
