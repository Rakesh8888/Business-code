const encoder = new TextEncoder();
const iterations = 210_000;
const keyLength = 32;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function derive(password: string, salt: Uint8Array): Promise<Uint8Array> {
  let stage = "import_key";
  try {
    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveBits"]
    );
    stage = "derive_bits";
    const bits = await globalThis.crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: toArrayBuffer(salt),
        iterations
      },
      key,
      keyLength * 8
    );
    return new Uint8Array(bits);
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error("Web Crypto PBKDF2 failed:", stage, name, error);
    throw new Error(`pbkdf2_webcrypto:${stage}:${name}`);
  }
}

function b64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function fromB64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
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
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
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
    return constantTimeEqual(actual, expected);
  } catch {
    return false;
  }
}
