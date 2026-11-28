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

const POOL_CACHE_KEY = "__SOCIALITY_NEON_POOL__";
const POOL_URL_CACHE_KEY = "__SOCIALITY_NEON_POOL_URL__";

export function json(data, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", "application/json; charset=utf-8");
  responseHeaders.set("Cache-Control", "no-store, max-age=0");
  return new Response(JSON.stringify(data), { status, headers: responseHeaders });
}

function getDatabaseConnectionString() {
  // On Vercel, put the pooled Neon connection string in DATABASE_URL.
  // The aliases allow common Vercel/Neon integrations without any Cloudflare
  // bindings. Never expose this value in logs or API responses.
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.NEON_DATABASE_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  const connectionString = candidates.find(
    (value) => typeof value === "string" && value.trim().length > 0,
  );

  if (!connectionString) {
    const error = new Error(
      "Neon PostgreSQL is not configured. Set DATABASE_URL in Vercel Environment Variables.",
    );
    error.code = "DATABASE_URL_NOT_CONFIGURED";
    throw error;
  }

  return connectionString.trim();
}

function getPool() {
  const connectionString = getDatabaseConnectionString();
  const root = globalThis;
  const cachedPool = root[POOL_CACHE_KEY];

  if (cachedPool && root[POOL_URL_CACHE_KEY] === connectionString) {
    return cachedPool;
  }

  // Reuse one small pool per warm Vercel function instance. The Neon pooled
  // URL is recommended so multiple serverless instances do not exhaust the
  // database connection limit.
  const configuredMax = Number.parseInt(process.env.PG_POOL_MAX || "3", 10);
  const max = Number.isFinite(configuredMax)
    ? Math.min(5, Math.max(1, configuredMax))
    : 3;
  const pool = new pg.Pool({
    connectionString,
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 20_000,
    keepAlive: true,
    allowExitOnIdle: true,
  });

  pool.on("error", (error) => {
    console.error("SOCIALITY_DATABASE_POOL_ERROR", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      name: typeof error?.name === "string" ? error.name : "Error",
    });
  });

  // If the deployment environment is changed while a process is warm, stop
  // retaining the old pool. Vercel normally replaces the instance on deploy.
  if (cachedPool && root[POOL_URL_CACHE_KEY] !== connectionString) {
    cachedPool.end().catch(() => {});
  }
  root[POOL_CACHE_KEY] = pool;
  root[POOL_URL_CACHE_KEY] = connectionString;
  return pool;
}

/**
 * Run one callback on a checked-out PostgreSQL client. The client is always
 * released, including when a query or transaction fails.
 */
export async function db(callback) {
  if (typeof callback !== "function") {
    throw new TypeError("db(callback) requires a function");
  }
  const client = await getPool().connect();
  try {
    return await callback(client);
  } finally {
    client.release();
  }
}

function cookieSecurityAttribute() {
  return process.env.NODE_ENV === "production" ? "; Secure" : "";
}

export function sessionCookie(token) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${cookieSecurityAttribute()}; Max-Age=2592000`;
}

export function expiredCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax${cookieSecurityAttribute()}; Max-Age=0`;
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
    [createRecordId(), userId, hashSessionToken(token)],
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
    [hashSessionToken(token)],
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
      [hashSessionToken(token)],
    );
  }
}
