import pg from "pg";
import {
  createRecordId,
  createSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "./auth-crypto.js";

export const COOKIE = "sociality_session";

export { hashPassword, verifyPassword, createRecordId };

export function json(data, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
}

function getDatabaseConnectionString() {
  // Vercel/Neon deployments expose the PostgreSQL URL as an environment
  // variable. Keep aliases for the common Neon and Vercel integration names.
  const names = [
    "DATABASE_URL",
    "NEON_DATABASE_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "DATABASE_URL_UNPOOLED",
    "HYPERDRIVE_CONNECTION_STRING",
  ];
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export async function db(callback) {
  const connectionString = getDatabaseConnectionString();
  if (!connectionString) {
    const error = new Error(
      "Connexion Neon non configurée : ajoute DATABASE_URL (ou POSTGRES_URL / NEON_DATABASE_URL) dans les variables d'environnement Vercel.",
    );
    error.code = "DATABASE_URL_NOT_CONFIGURED";
    throw error;
  }

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    query_timeout: 20_000,
  });

  try {
    await client.connect();
    return await callback(client);
  } finally {
    await client.end().catch(() => {});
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
  const token = createSessionToken();
  await client.query(
    `INSERT INTO sociality_sessions (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 days')`,
    [createRecordId(), userId, await hashSessionToken(token)],
  );
  return token;
}

export async function currentUser(request, client) {
  const token = readToken(request);
  if (!token || token.length > 200) return null;
  const tokenHash = await hashSessionToken(token);
  const result = await client.query(
    `SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
            u.bio, u.role, u.status, u.created_at
       FROM sociality_sessions s
       JOIN sociality_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()
        AND u.status = 'active'
      LIMIT 1`,
    [tokenHash],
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
      [await hashSessionToken(token)],
    );
  }
}
