// Run once after the TEST database schema is ready and DATABASE_URL + DEFAULT_TENANT_ID are set.
// Usage: OWNER_EMAIL=owner@example.com OWNER_PASSWORD="a-strong-password" OWNER_NAME="Owner Name" [OWNER_PHONE=+919876543210] node scripts/create-owner.mjs
import postgres from "postgres";
import { pbkdf2Sync, randomBytes } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL;
const email = String(process.env.OWNER_EMAIL || "").trim().toLowerCase();
const password = String(process.env.OWNER_PASSWORD || "");
const phone = String(process.env.OWNER_PHONE || "").trim().replace(/[\s()-]/g, "") || null;
const name = String(process.env.OWNER_NAME || "").trim();
const tenant = String(process.env.DEFAULT_TENANT_ID || "").trim();

if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password) || !name ||
    (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenant)) {
  console.error("Set OWNER_EMAIL, OWNER_PASSWORD (12-128 characters with uppercase, lowercase, number and symbol), OWNER_NAME, optional OWNER_PHONE, and a valid DEFAULT_TENANT_ID.");
  process.exit(1);
}

const iterations = 210_000;
const salt = randomBytes(16);
const derived = pbkdf2Sync(password, salt, iterations, 32, "sha256");
const passwordHash = `pbkdf2-sha256:${iterations}:${salt.toString("base64")}:${derived.toString("base64")}`;
const sql = postgres(databaseUrl, { max: 1, prepare: false });
try {
  const branches = await sql`SELECT id FROM branches WHERE tenant_id=${tenant} AND branch_code='BR-001' AND active=true LIMIT 1`;
  if (!branches.length) throw new Error("Default branch BR-001 is missing. Apply Trace360 migration 020 first.");
  const inserted = await sql`
    INSERT INTO users(tenant_id, branch_id, email, phone, full_name, password_hash, role, active)
    VALUES(${tenant}, ${branches[0].id}, ${email}, ${phone}, ${name}, ${passwordHash}, 'owner', true)
    ON CONFLICT DO NOTHING
    RETURNING id
  `;
  if (inserted.length) console.log("Owner account created. Sign in using email and password.");
  else console.log("No account was created because this tenant/email/mobile combination already exists.");
} finally {
  await sql.end();
}
