import { pbkdf2Sync, timingSafeEqual } from "node:crypto";

const iterations = 210_000;
const keyLength = 32;
const digest = "sha256";

function b64(bytes: Uint8Array) {
  return Buffer.from(bytes).toString("base64");
}

function fromB64(value: string) {
  return new Uint8Array(Buffer.from(value, "base64"));
}

function derive(password: string, salt: Uint8Array): Uint8Array {
  try {
    // Use the synchronous OpenSSL-backed implementation exposed by node:crypto.
    // The asynchronous Workers shim previously failed with NotSupportedError.
    return new Uint8Array(
      pbkdf2Sync(password, Buffer.from(salt), iterations, keyLength, digest)
    );
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("Synchronous Node PBKDF2 failed:", name, error);
    throw new Error(`pbkdf2_node_crypto_sync:${name}`);
  }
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
    return actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  } catch {
    return false;
  }
}
