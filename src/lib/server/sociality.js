import pg from "pg";
import { env } from "cloudflare:workers";

const encoder = new TextEncoder();
export const COOKIE = "sociality_session";

export function json(data, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
}

export async function db(callback) {
  const connectionString = env.HYPERDRIVE?.connectionString;
  if (!connectionString) {
    const error = new Error("Hyperdrive binding HYPERDRIVE is not configured");
    error.code = "HYPERDRIVE_NOT_CONFIGURED";
    throw error;
  }

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10000,
    query_timeout: 20000,
  });

  try {
    await client.connect();
    return await callback(client);
  } finally {
    // Close the client whether a query succeeds or fails.
    await client.end().catch(() => {});
  }
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new Error("Invalid base64url value");
  }
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

async function digest(value) {
  const result = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return base64UrlEncode(new Uint8Array(result));
}

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 1 || password.length > 128) {
    throw new Error("Invalid password input");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 210000;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return `pbkdf2-sha256$${iterations}$${base64UrlEncode(salt)}$${base64UrlEncode(new Uint8Array(derivedBits))}`;
}

export async function verifyPassword(password, storedHash) {
  try {
    if (typeof password !== "string" || typeof storedHash !== "string") return false;
    const parts = storedHash.split("$");
    if (parts.length !== 4) return false;
    const [algorithm, count, saltText, hashText] = parts;
    const iterations = Number(count);
    if (
      algorithm !== "pbkdf2-sha256" ||
      !Number.isInteger(iterations) ||
      iterations < 100000 ||
      iterations > 500000
    ) {
      return false;
    }

    const expected = base64UrlDecode(hashText);
    const salt = base64UrlDecode(saltText);
    if (expected.length !== 32 || salt.length !== 16) return false;

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const derived = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      key,
      expected.length * 8,
    ));

    if (derived.length !== expected.length) return false;
    let difference = 0;
    for (let index = 0; index < derived.length; index += 1) {
      difference |= derived[index] ^ expected[index];
    }
    return difference === 0;
  } catch {
    return false;
  }
}

export function sessionCookie(token) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`;
}

export function expiredCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function readToken(request) {
  const cookies = request.headers.get("cookie") || "";
  for (const item of cookies.split(";")) {
    const separator = item.indexOf("=");
    if (separator > 0 && item.slice(0, separator).trim() === COOKIE) {
      return item.slice(separator + 1).trim();
    }
  }
  return null;
}

export async function createSession(client, userId) {
  const token = base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  await client.query(
    `INSERT INTO sociality_sessions (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 days')`,
    [crypto.randomUUID(), userId, await digest(token)],
  );
  return token;
}

export async function currentUser(request, client) {
  const token = readToken(request);
  if (!token || token.length > 200) return null;

  const result = await client.query(
    `SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
            u.bio, u.role, u.status, u.created_at
       FROM sociality_sessions s
       JOIN sociality_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()
        AND u.status = 'active'
      LIMIT 1`,
    [await digest(token)],
  );
  return result.rows[0] || null;
}

export function safeUser(user) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.display_name,
    avatarUrl: user.avatar_url,
    bio: user.bio,
    role: user.role,
    status: user.status,
    createdAt: user.created_at,
  };
}

export async function logoutSession(request, client) {
  const token = readToken(request);
  if (token) {
    await client.query(
      "DELETE FROM sociality_sessions WHERE token_hash = $1",
      [await digest(token)],
    );
  }
}
