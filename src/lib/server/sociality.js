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
  // Vercel / Node.js: prefer the pooled Neon URL supplied as DATABASE_URL.
  // Aliases are supported so the same code works with common hosting setups.
  const candidates = [
    process.env.DATABASE_URL,
    process.env.NEON_DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.HYPERDRIVE_CONNECTION_STRING,
  ];

  const connectionString = candidates.find(
    (value) => typeof value === "string" && value.trim().length > 0,
  );

  if (!connectionString) {
    const error = new Error(
      "Database connection is not configured. Set DATABASE_URL to the Neon PostgreSQL connection string.",
    );
    error.code = "DATABASE_URL_NOT_CONFIGURED";
    throw error;
  }

  return connectionString.trim();
}

export async function db(callback) {
  const connectionString = getDatabaseConnectionString();
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    query_timeout: 20_000,
    keepAlive: true,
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
