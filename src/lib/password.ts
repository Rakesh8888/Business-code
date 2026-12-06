import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha256";
import { utf8ToBytes } from "@noble/hashes/utils";

const iterations = 210_000;
const keyLength = 32;

function b64(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("base64");
}

function fromB64(value: string) {
  return new Uint8Array(Buffer.from(value, "base64"));
}

function derive(password: string, salt: Uint8Array): Uint8Array {
  // Pure JavaScript PBKDF2-HMAC-SHA256 avoids unsupported Node/WebCrypto
  // compatibility shims in the Cloudflare Workers runtime.
  return pbkdf2(sha256, utf8ToBytes(password), salt, {
    c: iterations,
    dkLen: keyLength,
  });
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

export async function hashPassword(password: string) {
  let stage = "validation";
  try {
    if (
      password.length < 12 ||
      password.length > 128 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[^A-Za-z0-9]/.test(password)
    ) {
      throw new Error("Password does not meet the required complexity.");
    }
    stage = "random_salt";
    const salt = crypto.getRandomValues(new Uint8Array(16));
    stage = "pbkdf2_derive";
    const derived = derive(password, salt);
    stage = "base64_encode";
    return `pbkdf2-sha256:${iterations}:${b64(salt)}:${b64(derived)}`;
  } catch (error) {
    console.error("Password hash failed at:", stage, error);
    const detail = error instanceof Error ? error.message : "unknown_error";
    throw new Error(`password_hash:${stage}:${detail}`);
  }
}

export async function verifyPassword(password: string, stored: string) {
  try {
    const [algorithm, count, saltText, hashText] = stored.split(":");
    if (algorithm !== "pbkdf2-sha256" || Number(count) !== iterations || !saltText || !hashText) return false;
    const actual = derive(password, fromB64(saltText));
    const expected = fromB64(hashText);
    return constantTimeEqual(actual, expected);
  } catch {
    return false;
  }
}
