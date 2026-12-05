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

function detectDeviceLabel(userAgent) {
  const value = String(userAgent || "").slice(0, 320);
  const browser = /Edg\//i.test(value) ? "Edge" : /Firefox\//i.test(value) ? "Firefox" : /CriOS|Chrome\//i.test(value) ? "Chrome" : /Safari\//i.test(value) ? "Safari" : "Navigateur";
  const device = /iPhone|iPad|Android/i.test(value) ? "Mobile" : /Windows|Macintosh|Linux/i.test(value) ? "Ordinateur" : "Appareil";
  return `${device} · ${browser}`;
}

export async function createSession(client, userId, request = null) {
  const token = createSessionToken();
  const userAgent = String(request?.headers?.get?.("user-agent") || "").replace(/[\r\n\0]/g, " ").slice(0, 320);
  await client.query(
    `INSERT INTO public.sociality_sessions
       (id, user_id, token_hash, expires_at, created_at, last_seen_at, device_label, user_agent)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 days', NOW(), NOW(), $4, $5)`,
    [createRecordId(), userId, await hashSessionToken(token), detectDeviceLabel(userAgent), userAgent],
  );
  return token;
}

export async function currentUser(request, client) {
  const token = readToken(request);
  if (!token || token.length > 200) return null;
  const tokenHash = await hashSessionToken(token);
  // Device activity is sampled at most once every five minutes to avoid a write
  // for every API request while keeping the account session list useful.
  await client.query(
    `UPDATE public.sociality_sessions SET last_seen_at=NOW()
      WHERE token_hash=$1 AND expires_at>NOW()
        AND (last_seen_at IS NULL OR last_seen_at<NOW()-INTERVAL '5 minutes')`,
    [tokenHash],
  );
  // Reactivate only the account associated with this valid session when a
  // temporary suspension has expired. Permanent bans are never auto-lifted.
  await client.query(
    `UPDATE public.sociality_users u
        SET status='active', suspended_until=NULL, updated_at=NOW()
       FROM public.sociality_sessions s
      WHERE s.user_id=u.id AND s.token_hash=$1 AND s.expires_at>NOW()
        AND u.status='suspended' AND u.suspended_until IS NOT NULL AND u.suspended_until<=NOW()`,
    [tokenHash],
  );
  const result = await client.query(
    `SELECT u.id, u.email, u.username, u.display_name, u.avatar_url,
            u.bio, u.pronouns, u.birthday, s.id::text AS session_id,
            u.role, u.status, u.created_at, u.is_private, u.suspended_until, u.onboarding_completed_at,
            u.account_type, u.subscription_tier, u.verification_status,
            u.profile_banner_media_id, u.profile_links, u.profile_sections, u.profile_customization,
            COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
              FROM public.sociality_user_identity_badges b
              WHERE b.user_id = u.id AND b.badge_key IS NOT NULL AND (b.expires_at IS NULL OR b.expires_at > NOW())), '[]'::json) AS identity_badges
       FROM public.sociality_sessions s
       JOIN public.sociality_users u ON u.id = s.user_id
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
    pronouns: user.pronouns || "",
    birthday: user.birthday ? String(user.birthday).slice(0, 10) : "",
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
