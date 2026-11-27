import pg from "pg";
import { env } from "cloudflare:workers";

const enc = new TextEncoder();

export const COOKIE = "sociality_session";
export const MAX_AGE = 2592000;

export function json(data, status = 200, headers = {}) {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json; charset=utf-8");
  h.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: h });
}

export async function db(fn) {
  const client = new pg.Client({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 10000,
    query_timeout: 20000
  });

  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

function b64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function digest(value) {
  return b64(new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(value))
  ));
}

export async function passwordHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 210000;

  const key = await crypto.subtle.importKey(
    "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt,
    iterations
  }, key, 256);

  return `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [algorithm, count, saltText, hashText] = stored.split("$");
    const iterations = Number(count);

    if (algorithm !== "pbkdf2-sha256" ||
        !Number.isInteger(iterations) ||
        iterations < 100000 || iterations > 500000) return false;

    const normalized = saltText.replace(/-/g, "+").replace(/_/g, "/");
    const salt = Uint8Array.from(
      atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)),
      c => c.charCodeAt(0)
    );

    const expectedText = hashText.replace(/-/g, "+").replace(/_/g, "/");
    const expected = Uint8Array.from(
      atob(expectedText + "=".repeat((4 - expectedText.length % 4) % 4)),
      c => c.charCodeAt(0)
    );

    const key = await crypto.subtle.importKey(
      "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]
    );

    const result = new Uint8Array(await crypto.subtle.deriveBits({
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations
    }, key, expected.length * 8));

    if (result.length !== expected.length) return false;

    let diff = 0;
    for (let i = 0; i < result.length; i++) diff |= result[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

function cookieValue(request) {
  const cookies = request.headers.get("cookie") || "";
  for (const item of cookies.split(";")) {
    const i = item.indexOf("=");
    if (i < 0) continue;
    if (item.slice(0, i).trim() === COOKIE) {
      return item.slice(i + 1).trim();
    }
  }
  return null;
}

export function sessionCookie(token) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`;
}

export function expiredCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function createSession(client, userId) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await digest(token);

  await client.query(
    `INSERT INTO sociality_sessions (id,user_id,token_hash,expires_at)
     VALUES ($1,$2,$3,NOW()+INTERVAL '30 days')`,
    [crypto.randomUUID(), userId, tokenHash]
  );

  return token;
}

export async function currentUser(request, client) {
  const token = cookieValue(request);
  if (!token || token.length > 200) return null;

  const tokenHash = await digest(token);

  const r = await client.query(
    `SELECT u.id,u.email,u.username,u.display_name,
       u.avatar_url,u.bio,u.role,u.status,u.created_at
     FROM sociality_sessions s
     JOIN sociality_users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at>NOW()
       AND u.status='active'
     LIMIT 1`,
    [tokenHash]
  );

  return r.rows[0] || null;
}

export function safeUser(u) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.display_name,
    avatarUrl: u.avatar_url,
    bio: u.bio,
    role: u.role,
    status: u.status,
    createdAt: u.created_at
  };
}

export async function requireUser(request, client) {
  const user = await currentUser(request, client);
  return user || null;
}