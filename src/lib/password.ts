import { pbkdf2, timingSafeEqual } from "node:crypto";

const iterations = 210_000;
const keyLength = 32;
const digest = "sha256";

async function derive(password: string, salt: Uint8Array): Promise<Uint8Array> {
  try {
    // Use Node's native crypto PBKDF2 implementation in Workers. This avoids
    // the failing WebCrypto deriveBits path while keeping the same stored hash
    // format and work factor for existing accounts.
    const derived = await new Promise<Buffer>((resolve, reject) => {
      pbkdf2(password, Buffer.from(salt), iterations, keyLength, digest, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
    return new Uint8Array(derived);
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("Node crypto PBKDF2 failed:", name, error);
    throw new Error(`pbkdf2_node_crypto:${name}`);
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
    const detail = error instanceof Error ? error.message : "unknown_error";
    throw new Error(`password_hash:${stage}:${detail}`);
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
