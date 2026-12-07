import { createHmac } from "node:crypto";
import { isIP } from "node:net";

/** Strict browser-origin verification for state-changing requests. */
export function isSameOriginRequest(request) {
  const origin = request?.headers?.get?.("origin");
  if (!origin || origin === "null") return false;
  try {
    const requestOrigin = new URL(request.url).origin;
    const suppliedOrigin = new URL(origin).origin;
    if (requestOrigin !== suppliedOrigin) return false;
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite === "cross-site") return false;
    return true;
  } catch {
    return false;
  }
}

export function isSocialityAdmin(user) {
  const role = String(user?.role || "").toLowerCase().replace(/[\s-]+/g, "_");
  return ["admin", "semi_admin", "super_admin"].includes(role);
}

function getRateLimitSecret() {
  const secret = process.env.SOCIALITY_RATE_LIMIT_SECRET || process.env.DATABASE_URL ||
    process.env.NEON_DATABASE_URL || process.env.POSTGRES_URL;
  if (!secret) {
    const error = new Error("SOCIALITY_RATE_LIMIT_SECRET or DATABASE_URL is required for authentication rate limiting.");
    error.code = "SOCIALITY_RATE_LIMIT_SECRET_MISSING";
    throw error;
  }
  return secret;
}

function digestScope(action, value) {
  return createHmac("sha256", getRateLimitSecret())
    .update(`${action}:${String(value || "unknown").trim().toLowerCase()}`)
    .digest("hex");
}

function requestIp(request) {
  // Trust the platform-populated single-address headers, not the user-controlled
  // first element of X-Forwarded-For.
  const cloudflareIp = request.headers.get("cf-connecting-ip");
  const realIp = request.headers.get("x-real-ip");
  // Vercel appends the socket peer to the right side of X-Forwarded-For.
  // Never use the left-most value: it may be supplied by the client.
  const forwarded = request.headers.get("x-forwarded-for");
  const forwardedPeer = forwarded ? forwarded.split(",").map((part) => part.trim()).filter(Boolean).at(-1) : "";
  const candidate = realIp || cloudflareIp || forwardedPeer;
  // Store only a bounded address string before HMAC. Reject malformed values
  // rather than creating unbounded/attacker-controlled rate-limit keys.
  const value = String(candidate || "").trim().slice(0, 120);
  return isIP(value) ? value : "";
}

let lastRateLimitSweepAt = 0;
async function sweepExpiredRateLimitRows(client) {
  if (Date.now() - lastRateLimitSweepAt < 60 * 60 * 1000) return;
  lastRateLimitSweepAt = Date.now();
  await client.query(
    `DELETE FROM public.sociality_auth_rate_limits
      WHERE ctid IN (
        SELECT ctid FROM public.sociality_auth_rate_limits
         WHERE reset_at < NOW() - INTERVAL '1 day'
         ORDER BY reset_at ASC LIMIT 200
      )`,
  ).catch((error) => {
    console.warn("SOCIALITY_RATE_LIMIT_SWEEP_SKIPPED", { code: error?.code || "UNKNOWN" });
  });
}

/**
 * Database-backed fixed-window limiter. It requires the V107 migration.
 * IP and account identifiers are HMACed; raw values are never persisted.
 */
export async function consumeAuthRateLimit(client, request, action, identifier) {
  await sweepExpiredRateLimitRows(client);
  const policy = action === "register"
    ? { windowSeconds: 3600, ipLimit: 100, identifierLimit: 3 }
    : { windowSeconds: 900, ipLimit: 120, identifierLimit: 10 };
  const ip = requestIp(request);
  const normalizedIdentifier = String(identifier || "unknown").trim().toLowerCase();
  const scopes = [
    // IP scope limits broad abuse. Identifier scope is bound to the same IP
    // where available so a remote attacker cannot lock a victim account for
    // every other network by repeatedly submitting the victim's username.
    ...(ip ? [{ kind: "ip", value: ip, limit: policy.ipLimit }] : []),
    { kind: "identifier", value: `${normalizedIdentifier}|${ip || "no-trusted-ip"}`, limit: policy.identifierLimit },
  ];

  const bumpScope = async (scope) => {
    const scopeHash = digestScope(`${action}:${scope.kind}`, scope.value);
    const result = await client.query(
      `INSERT INTO public.sociality_auth_rate_limits
         (action, scope_hash, attempts, reset_at, updated_at)
       VALUES ($1, $2, 1, NOW() + ($3 * INTERVAL '1 second'), NOW())
       ON CONFLICT (action, scope_hash) DO UPDATE SET
         attempts = CASE
           WHEN sociality_auth_rate_limits.reset_at <= NOW() THEN 1
           ELSE sociality_auth_rate_limits.attempts + 1
         END,
         reset_at = CASE
           WHEN sociality_auth_rate_limits.reset_at <= NOW() THEN NOW() + ($3 * INTERVAL '1 second')
           ELSE sociality_auth_rate_limits.reset_at
         END,
         updated_at = NOW()
       RETURNING attempts,
         GREATEST(1, CEIL(EXTRACT(EPOCH FROM (reset_at - NOW()))))::int AS retry_after`,
      [action, scopeHash, policy.windowSeconds],
    );
    return result.rows[0] || {};
  };

  // Check the shared IP bucket first. Once it is exhausted, do not create
  // identifier buckets for every new username; this prevents cheap row churn.
  if (ip) {
    const ipRow = await bumpScope(scopes[0]);
    if (Number(ipRow.attempts || 0) > policy.ipLimit) {
      return { limited: true, retryAfter: Math.max(1, Number(ipRow.retry_after || policy.windowSeconds)) };
    }
  }
  const identifierScope = scopes[scopes.length - 1];
  const identifierRow = await bumpScope(identifierScope);
  if (Number(identifierRow.attempts || 0) > identifierScope.limit) {
    return { limited: true, retryAfter: Math.max(1, Number(identifierRow.retry_after || policy.windowSeconds)) };
  }
  return { limited: false, retryAfter: 0 };
}

/** Clear only the per-account login bucket after a successful login. Keep the
 * IP bucket intact so repeated successful logins cannot reset IP-wide limits. */
export async function clearIdentifierAuthRateLimit(client, request, action, identifier) {
  const ip = requestIp(request);
  const normalizedIdentifier = String(identifier || "unknown").trim().toLowerCase();
  const scopeHash = digestScope(`${action}:identifier`, `${normalizedIdentifier}|${ip || "no-trusted-ip"}`);
  await client.query(
    `DELETE FROM public.sociality_auth_rate_limits
      WHERE action = $1 AND scope_hash = $2`,
    [action, scopeHash],
  );
}

let dummyHashPromise;
/** Always performs one PBKDF2 verification, even when the account is absent. */
export async function verifyPasswordOrDummy(password, storedHash) {
  const { hashPassword, verifyPassword } = await import("./auth-crypto.js");
  const validStoredHash = typeof storedHash === "string" &&
    /^pbkdf2-sha256\$(?:100000|1[0-9]{5}|2[0-4][0-9]{4}|250000)\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/.test(storedHash);
  const candidate = validStoredHash
    ? storedHash
    : await (dummyHashPromise ||= hashPassword("SOCIALITY-INVALID-ACCOUNT-CHECK-2026!"));
  const matches = await verifyPassword(password, candidate);
  return Boolean(validStoredHash && matches);
}

const COMMON_PASSWORDS = new Set([
  "password", "password123", "password123456", "123456789012", "1234567890", "qwerty123456",
  "azerty123456", "admin123456", "bonjour12345", "sociality123", "letmein12345",
  "iloveyou12345", "welcome12345", "football12345", "gabonaise1234",
]);

export function isWeakPassword(value) {
  const password = String(value || "");
  if (password.length < 12 || password.length > 128) return true;
  const normalized = password.toLowerCase().replace(/[\s._-]+/g, "");
  if (COMMON_PASSWORDS.has(normalized)) return true;
  if (/^(.)\1{11,}$/.test(password)) return true;
  if (/^(0123456789|1234567890|0987654321|qwertyuiop|azertyuiop)/i.test(password)) return true;
  return false;
}

const INTERNAL_API_KEYS = new Set([
  'diagnostic', 'missingRelations', 'missingColumns', 'missingTables',
  'relation', 'column', 'table', 'constraint', 'schema', 'position',
  'routine', 'sql', 'sqlState', 'sqlstate', 'hint', 'where',
]);
const POSTGRES_ERROR_TEXT = /(?:relation\s+[\"'][^\"']+[\"']\s+does not exist|column\s+[\"']?[^\"']+[\"']?\s+does not exist|violates [^\n]{0,100} constraint|syntax error at or near|permission denied for relation|could not connect to server|no pg_hba\.conf entry|database [^\n]{0,100} does not exist)/i;
const POSTGRES_INTERNAL_CODES = new Set([
  '08000', '08001', '08006', '23502', '23503', '23505', '23514',
  '25P02', '28P01', '42P01', '42703', '42501', '53300', '57014', '57P01',
]);
const POSTGRES_SQLSTATE = /^(?:08|09|0A|0B|0F|0L|0P|0Z|20|21|22|23|24|25|26|27|28|2B|2D|2F|34|38|39|3B|3D|3F|40|42|44|53|54|55|57|58|72|F0|HV|P0|XX)[0-9A-Z]{3}$/;

/** Strip schema/SQL internals from API payloads; detailed context belongs in server logs. */
export function sanitizePublicApiPayload(value) {
  if (Array.isArray(value)) return value.map(sanitizePublicApiPayload);
  if (!value || typeof value !== 'object') return value;
  const output = {};
  for (const [key, nested] of Object.entries(value)) {
    if (INTERNAL_API_KEYS.has(key)) continue;
    if (key === 'code' && (POSTGRES_SQLSTATE.test(String(nested || '').toUpperCase()) || POSTGRES_INTERNAL_CODES.has(String(nested || '').toUpperCase()))) {
      output.code = 'DATABASE_ERROR';
      continue;
    }
    if ((key === 'error' || key === 'message') && typeof nested === 'string' && POSTGRES_ERROR_TEXT.test(nested)) {
      output[key] = 'Une erreur interne est survenue. Les détails ont été enregistrés côté serveur.';
      continue;
    }
    output[key] = sanitizePublicApiPayload(nested);
  }
  return output;
}
