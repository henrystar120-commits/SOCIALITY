import {
  createHash,
  pbkdf2 as nodePbkdf2,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";

// Cloudflare Workers rejects native PBKDF2 operations above 100,000 iterations.
// New hashes therefore use the supported 100,000 native iterations. Existing
// SOCIALITY hashes made with 210,000 iterations are verified by noble-hashes,
// a portable JavaScript implementation that does not invoke the capped API.
const PBKDF2_NEW_ITERATIONS = 100_000;
const PBKDF2_NATIVE_MAX_ITERATIONS = 100_000;
const PBKDF2_MIN_ITERATIONS = 100_000;
const PBKDF2_MAX_ITERATIONS = 250_000;
const PBKDF2_KEY_BYTES = 32;
const PBKDF2_SALT_BYTES = 16;
const encoder = new TextEncoder();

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

function deriveNativePbkdf2(password, salt, iterations, keyLength) {
  return new Promise((resolve, reject) => {
    nodePbkdf2(password, salt, iterations, keyLength, "sha256", (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(new Uint8Array(derivedKey));
    });
  });
}

async function derivePbkdf2(password, salt, iterations, keyLength) {
  // Use Cloudflare's native implementation only within its documented runtime
  // ceiling. It is considerably faster for normal new-account registration.
  if (iterations <= PBKDF2_NATIVE_MAX_ITERATIONS) {
    try {
      return await deriveNativePbkdf2(password, salt, iterations, keyLength);
    } catch (nativeError) {
      // Fall through to the portable implementation if the runtime rejects the
      // native operation. Do not swallow the fallback error.
      if (!nativeError) throw new Error("Native PBKDF2 failed");
    }
  }

  return pbkdf2Async(
    sha256,
    encoder.encode(password),
    salt,
    { c: iterations, dkLen: keyLength, asyncTick: 5 },
  );
}

/**
 * Stable SOCIALITY storage format:
 * pbkdf2-sha256$iterations$salt-base64url$derived-key-base64url
 * New hashes use 100,000 iterations, the Cloudflare Workers native ceiling.
 */
export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 1 || password.length > 128) {
    throw new TypeError("Invalid password input");
  }

  const salt = randomBytes(PBKDF2_SALT_BYTES);
  const derived = await derivePbkdf2(
    password,
    salt,
    PBKDF2_NEW_ITERATIONS,
    PBKDF2_KEY_BYTES,
  );

  return `pbkdf2-sha256$${PBKDF2_NEW_ITERATIONS}$${encodeBase64Url(salt)}$${encodeBase64Url(derived)}`;
}

/**
 * Supports new 100k hashes and legacy 210k hashes created by SOCIALITY V1–V4.1.
 * The legacy path uses noble-hashes because Workers caps native PBKDF2 at 100k.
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

  if (salt.length !== PBKDF2_SALT_BYTES || expected.length !== PBKDF2_KEY_BYTES) {
    return false;
  }

  const derived = await derivePbkdf2(password, salt, iterations, expected.length);
  return timingSafeEqual(derived, expected);
}

/** SHA-256 token digest; remains byte-for-byte compatible with existing sessions. */
export function hashSessionToken(token) {
  return encodeBase64Url(createHash("sha256").update(token, "utf8").digest());
}

export function createSessionToken() {
  return encodeBase64Url(randomBytes(32));
}

export function createRecordId() {
  return randomUUID();
}
