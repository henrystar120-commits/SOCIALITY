import { identityBadgesForUser as loadOptionalIdentityBadges } from "./identity-badges.js";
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

export async function currentUser(request, client) {
  const token = readToken(request);
  if (!token || token.length > 200) return null;

  const tokenHash = await hashSessionToken(token);
  // Keep session resolution dependent only on the two core relations and the
  // four core session columns. Optional profile/badge columns are read from
  // to_jsonb(u), so a partially applied profile migration cannot lock out a
  // valid account or disable private features.
  const result = await client.query(
    `SELECT s.user_id, to_jsonb(u) AS user_data
       FROM public.sociality_sessions s
       JOIN public.sociality_users u ON u.id::text = s.user_id::text
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()
      LIMIT 1`,
    [tokenHash],
  );

  const raw = result.rows[0]?.user_data;
  if (!raw || typeof raw !== "object") return null;

  let status = String(raw.status || "active").toLowerCase();
  if (status === "suspended") {
    const suspendedUntil = raw.suspended_until ? Date.parse(String(raw.suspended_until)) : NaN;
    if (Number.isFinite(suspendedUntil) && suspendedUntil <= Date.now()) {
      try {
        const restored = await client.query(
          `UPDATE public.sociality_users
              SET status='active'
            WHERE id::text=$1::text AND status='suspended'`,
          [String(raw.id ?? result.rows[0].user_id)],
        );
        if (restored.rowCount > 0) status = "active";
      } catch (error) {
        // Reactivation is secondary. A schema mismatch here must not turn a
        // valid session lookup into an HTTP 503.
        console.warn("SOCIALITY_SESSION_REACTIVATION_SKIPPED", {
          code: typeof error?.code === "string" ? error.code : "UNKNOWN",
        });
      }
    }
  }
  if (status !== "active") return null;

  const user = {
    ...raw,
    id: raw.id ?? result.rows[0].user_id,
    status: "active",
    email: raw.email || "",
    username: raw.username || "",
    display_name: raw.display_name || raw.username || "Membre SOCIALITY",
    avatar_url: raw.avatar_url || "",
    bio: raw.bio || "",
    role: raw.role || "user",
    is_private: raw.is_private === true || raw.is_private === "true",
    account_type: raw.account_type || "personal",
    subscription_tier: raw.subscription_tier || "free",
    verification_status: raw.verification_status || "none",
    profile_links: Array.isArray(raw.profile_links) ? raw.profile_links : [],
    profile_sections: Array.isArray(raw.profile_sections) ? raw.profile_sections : [],
    profile_customization: raw.profile_customization && typeof raw.profile_customization === "object" ? raw.profile_customization : {},
    // Badges are fetched once by /api/auth/me or public-profile readers; they
    // are intentionally absent from every per-request authorization lookup.
    identity_badges: [],
  };
  return user;
}

/**
 * Read display-only identity badges independently from the authentication query.
 * Missing optional badge schema must never prevent a valid session from working.
 */
export async function loadIdentityBadgesForUser(client, userId) {
  return loadOptionalIdentityBadges(client, userId);
}

/**
 * Returns the public identity badges attached to a user record.
 * Accepts either a database row (identity_badges) or a safe user object
 * (identityBadges). Keeping this helper here preserves the API used by
 * authentication/profile routes without requiring an additional database
 * round-trip.
 */
export function identityBadgesForUser(user) {
  if (!user || typeof user !== "object") return [];
  const badges = Array.isArray(user.identity_badges)
    ? user.identity_badges
    : Array.isArray(user.identityBadges)
      ? user.identityBadges
      : [];
  return [...new Set(badges.filter((badge) => typeof badge === "string" && badge.trim()).map((badge) => badge.trim()))];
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
