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
  // Neon PostgreSQL is the single source of truth. DATABASE_URL is the
  // canonical Vercel environment variable; the aliases preserve compatibility
  // with existing Neon/Vercel integrations without relying on Cloudflare.
  const candidates = [
    process.env.DATABASE_URL,
    process.env.NEON_DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.DATABASE_URL_UNPOOLED,
  ];
  const value = candidates.find(
    (candidate) => typeof candidate === "string" && candidate.trim().length > 0,
  );

  if (!value) {
    const error = new Error(
      "Connexion Neon non configurée : ajoute DATABASE_URL dans les variables d'environnement Vercel.",
    );
    error.code = "DATABASE_URL_NOT_CONFIGURED";
    throw error;
  }

  return value.trim();
}

const POOL_CACHE_KEY = "__SOCIALITY_NEON_POOL__";

function getPool() {
  const connectionString = getDatabaseConnectionString();
  const cached = globalThis[POOL_CACHE_KEY];

  if (cached?.connectionString === connectionString && cached.pool) {
    return cached.pool;
  }

  // A warm Vercel Node.js instance reuses this pool between requests. Keep
  // the pool deliberately small because Vercel may run many instances and
  // Neon is accessed through its pooled connection string (DATABASE_URL).
  if (cached?.pool) {
    void cached.pool.end().catch(() => {});
  }

  const pool = new pg.Pool({
    connectionString,
    max: 1,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 20_000,
    statement_timeout: 20_000,
    keepAlive: true,
    allowExitOnIdle: true,
  });

  pool.on("error", (error) => {
    console.error("SOCIALITY_POSTGRES_POOL_ERROR", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      name: typeof error?.name === "string" ? error.name : "Error",
    });
  });

  globalThis[POOL_CACHE_KEY] = { connectionString, pool };
  return pool;
}

export async function db(callback) {
  const client = await getPool().connect();
  try {
    return await callback(client);
  } catch (error) {
    // Never return a client with an aborted/open transaction to the pool.
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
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

export async function identityBadgesForUser(client, userId) {
  const exists = await client.query(
    "SELECT to_regclass('public.sociality_user_identity_badges') IS NOT NULL AS present",
  );
  if (exists.rows[0]?.present !== true) return [];

  try {
    const result = await client.query(
      `SELECT badge_key
         FROM public.sociality_user_identity_badges
        WHERE user_id::text = $1
          AND badge_key IS NOT NULL
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY granted_at ASC`,
      [String(userId)],
    );
    return result.rows.map((row) => String(row.badge_key)).filter(Boolean);
  } catch (error) {
    // A missing/partially migrated public-badge table must not invalidate a
    // perfectly valid login session. Authorization always uses user.role,
    // never these public identity markers.
    if (error?.code === "42P01" || error?.code === "42703") return [];
    throw error;
  }
}

export async function currentUser(request, client) {
  const token = readToken(request);
  if (!token || token.length > 200) return null;
  const tokenHash = await hashSessionToken(token);

  // Read the full user row as JSON so newly added optional profile/identity
  // columns cannot make every existing session fail with PostgreSQL 42703.
  // The session table's four core fields remain mandatory and are checked by
  // /api/auth/status and /api/health/schema.
  const result = await client.query(
    `SELECT to_jsonb(u) AS user_data
       FROM public.sociality_sessions s
       JOIN public.sociality_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()
      LIMIT 1`,
    [tokenHash],
  );
  const user = result.rows[0]?.user_data;
  if (!user || typeof user !== "object" || Array.isArray(user)) return null;

  // Restore an expired temporary suspension without depending on the optional
  // updated_at column. Permanent bans and non-expired suspensions stay locked.
  if (user.status === "suspended" && user.suspended_until) {
    const suspendedUntil = Date.parse(String(user.suspended_until));
    if (Number.isFinite(suspendedUntil) && suspendedUntil <= Date.now()) {
      const restored = await client.query(
        `UPDATE public.sociality_users
            SET status = 'active'
          WHERE id = $1 AND status = 'suspended'`,
        [user.id],
      );
      if (restored.rowCount > 0) user.status = "active";
    }
  }

  if (user.status !== "active") return null;
  user.identity_badges = await identityBadgesForUser(client, user.id);
  return user;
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
    isPrivate: user.is_private === true,
    suspendedUntil: user.suspended_until || null,
    onboardingCompletedAt: user.onboarding_completed_at || null,
    onboardingCompleted: Boolean(user.onboarding_completed_at),
    accountType: user.account_type || "personal",
    subscriptionTier: user.subscription_tier || "free",
    verificationStatus: user.verification_status || "none",
    identityBadges: Array.isArray(user.identity_badges) ? user.identity_badges : [],
    bannerUrl: user.profile_banner_media_id ? `/api/profile/media/${encodeURIComponent(String(user.profile_banner_media_id))}` : "",
    profileLinks: Array.isArray(user.profile_links) ? user.profile_links : [],
    profileSections: Array.isArray(user.profile_sections) ? user.profile_sections : [],
    profileCustomization: user.profile_customization && typeof user.profile_customization === "object" ? user.profile_customization : {},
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
