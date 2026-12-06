import { timingSafeEqual } from "node:crypto";

const encoder = new TextEncoder();
const iterations = 210_000;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function derive(password: string, salt: Uint8Array) {
  let stage = "import_key";
  try {
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    stage = "derive_bits";
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: toArrayBuffer(salt), iterations },
      key,
      256
    );
    return new Uint8Array(bits);
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("PBKDF2 operation failed:", stage, name, error);
    throw new Error(`pbkdf2_${stage}:${name}`);
  }
}

function b64(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("base64");
}

function fromB64(value: string) {
  return new Uint8Array(Buffer.from(value, "base64"));
}

export async function hashPassword(password: string) {
  let stage = "validation";
  try {
    if (password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      throw new Error("Password does not meet the required complexity.");
    }
    stage = "random_salt";
    const salt = crypto.getRandomValues(new Uint8Array(16));
    stage = "pbkdf2_derive";
    const derived = await derive(password, salt);
    stage = "base64_encode";
    return `pbkdf2-sha256:${iterations}:${b64(salt)}:${b64(derived)}`;
  } catch (error) {
    console.error("Password hash failed at:", stage, error);
    throw new Error(`password_hash:${stage}`);
  }
}

export async function verifyPassword(password: string, stored: string) {
  try {
    const [algorithm, count, saltText, hashText] = stored.split(":");
    if (algorithm !== "pbkdf2-sha256" || Number(count) !== iterations || !saltText || !hashText) return false;
    const actual = await derive(password, fromB64(saltText));
    const expected = fromB64(hashText);
    return actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  } catch {
    return false;
  }
}
