import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/server-env";

function encryptionKey() {
  const value = getServerEnv("SECURITY_ENCRYPTION_KEY");
  if (!value || value.length < 32) throw new Error("SECURITY_ENCRYPTION_KEY must be configured with at least 32 random characters.");
  return createHash("sha256").update(value, "utf8").digest();
}

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(input: Buffer) {
  let bits = 0, value = 0, output = "";
  for (const byte of input) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}
export function base32Decode(input: string) {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const char of input.toUpperCase().replace(/=+$/,"").replace(/\s/g,"")) {
    const idx = alphabet.indexOf(char);
    if (idx < 0) throw new Error("Invalid authenticator secret.");
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export function encryptTotpSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}
export function decryptTotpSecret(value: string) {
  const [ivText, tagText, dataText] = value.split(".");
  if (!ivText || !tagText || !dataText) throw new Error("Invalid encrypted authenticator secret.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
}
function totpAt(secret: string, time: number) {
  const counter = BigInt(Math.floor(time / 30));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(counter);
  const digest = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | ((digest[offset+1] & 255) << 16) | ((digest[offset+2] & 255) << 8) | (digest[offset+3] & 255);
  return String(binary % 1_000_000).padStart(6, "0");
}
export function verifyTotp(secret: string, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const now = Date.now();
  for (const drift of [-30_000, 0, 30_000]) {
    const expected = Buffer.from(totpAt(secret, now + drift));
    const actual = Buffer.from(code);
    if (timingSafeEqual(expected, actual)) return true;
  }
  return false;
}
export function newTotpSecret() { return base32Encode(randomBytes(20)); }
export function newRecoveryCodes() {
  return Array.from({length: 10}, () => {
    const raw = randomBytes(8).toString("hex").toUpperCase();
    return raw.match(/.{1,4}/g)!.join("-");
  });
}
export function recoveryCodeHash(code: string) {
  const pepper = getServerEnv("SECURITY_ENCRYPTION_KEY");
  if (!pepper || pepper.length < 32) throw new Error("SECURITY_ENCRYPTION_KEY is not configured.");
  return createHmac("sha256", pepper).update(code.replace(/-/g,"").toUpperCase()).digest("hex");
}
