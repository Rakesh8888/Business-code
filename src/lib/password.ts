import { timingSafeEqual } from "node:crypto";
const encoder = new TextEncoder();
const iterations = 210_000;
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
async function derive(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: toArrayBuffer(salt), iterations }, key, 256));
}
function b64(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)); }
function fromB64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
export async function hashPassword(password: string) {
  if (password.length < 10) throw new Error("Password must contain at least 10 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256:${iterations}:${b64(salt)}:${b64(await derive(password, salt))}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [algorithm, count, saltText, hashText] = stored.split(":");
  if (algorithm !== "pbkdf2-sha256" || Number(count) !== iterations || !saltText || !hashText) return false;
  const actual = await derive(password, fromB64(saltText));
  const expected = fromB64(hashText);
  return actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}
