import {
  createHash,
  pbkdf2 as nodePbkdf2,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

const PBKDF2_ITERATIONS = 210_000;
const PBKDF2_KEY_BYTES = 32;
const PBKDF2_MIN_ITERATIONS = 100_000;
const PBKDF2_MAX_ITERATIONS = 500_000;

function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Invalid base64url value");
  }
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function derivePbkdf2(password, salt, iterations, keyLength) {
  return new Promise((resolve, reject) => {
    nodePbkdf2(password, salt, iterations, keyLength, "sha256", (error, derivedKey) => {
      if (error) reject(error);
      else resolve(new Uint8Array(derivedKey));
    });
  });
}

/**
 * Keep the historical SOCIALITY hash format so existing accounts remain valid:
 * pbkdf2-sha256$iterations$salt-base64url$derived-key-base64url
 */
export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 1 || password.length > 128) {
    throw new TypeError("Invalid password input");
  }

  const salt = randomBytes(16);
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_BYTES);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${encodeBase64Url(salt)}$${encodeBase64Url(derived)}`;
}

/**
 * Verifies both hashes created by the previous WebCrypto implementation and
 * hashes created by this Node.js-crypto implementation. Crypto runtime errors
 * are intentionally allowed to reach the API route's diagnostic handler.
 */
export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;

  const parts = storedHash.split("$");
  if (parts.length !== 4) return false;

  const [algorithm, count, saltText, hashText] = parts;
  const iterations = Number(count);
  if (
    algorithm !== "pbkdf2-sha256" ||
    !Number.isInteger(iterations) ||
    iterations < PBKDF2_MIN_ITERATIONS ||
    iterations > PBKDF2_MAX_ITERATIONS
  ) {
    return false;
  }

  let salt;
  let expected;
  try {
    salt = decodeBase64Url(saltText);
    expected = decodeBase64Url(hashText);
  } catch {
    return false;
  }

  if (salt.length !== 16 || expected.length !== PBKDF2_KEY_BYTES) return false;

  const derived = await derivePbkdf2(password, salt, iterations, expected.length);
  return timingSafeEqual(derived, expected);
}

/** SHA-256 token digest; output is byte-for-byte compatible with old WebCrypto sessions. */
export function hashSessionToken(token) {
  return encodeBase64Url(createHash("sha256").update(token, "utf8").digest());
}

export function createSessionToken() {
  return encodeBase64Url(randomBytes(32));
}

export function createRecordId() {
  return randomUUID();
}
