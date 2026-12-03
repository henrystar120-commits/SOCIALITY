import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { ACCOUNT_TYPE_KEYS, SUBSCRIPTION_TIER_KEYS, IDENTITY_BADGE_KEYS } from "../../../../lib/sociality-identity.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const READ_ROLES = new Set(["admin", "semi_admin", "super_admin"]);
const MANAGE_ROLES = new Set(["admin", "super_admin"]);
const RESERVED_BADGES = new Set(["founder", "cofounder", "official"]);
const IDENTITY_SELECT = `
  u.account_type, u.subscription_tier, u.verification_status,
  COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
    FROM public.sociality_user_identity_badges b
    WHERE b.user_id = u.id AND (b.expires_at IS NULL OR b.expires_at > NOW())), '[]'::json) AS identity_badges
`;

function normalizeRole(role) {
  const normalized = String(role || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (normalized === "superadmin") return "super_admin";
  if (normalized === "semiadmin") return "semi_admin";
  return normalized;
}
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}
function publicIdentity(row) {
  return {
    accountType: row.account_type || "personal",
    subscriptionTier: row.subscription_tier || "free",
    verificationStatus: row.verification_status || "none",
    identityBadges: Array.isArray(row.identity_badges) ? row.identity_badges : [],
    updatedAt: row.identity_updated_at || null,
  };
}
function cleanPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const username = String(body.username || "").trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) return null;
  const accountType = String(body.accountType || "personal");
  const subscriptionTier = String(body.subscriptionTier || "free");
  const verificationStatus = String(body.verificationStatus || "none");
  const badges = Array.isArray(body.badges) ? [...new Set(body.badges.map(String))] : [];
  if (!ACCOUNT_TYPE_KEYS.has(accountType) || !SUBSCRIPTION_TIER_KEYS.has(subscriptionTier)) return null;
  if (!new Set(["none", "verified"]).has(verificationStatus)) return null;
  if (badges.length > 8 || badges.some((badge) => !IDENTITY_BADGE_KEYS.has(badge))) return null;
  return { username, accountType, subscriptionTier, verificationStatus, badges };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: "Connexion requise." }, 401);
      const role = normalizeRole(actor.role);
      if (!READ_ROLES.has(role)) return json({ ok: false, error: "Accès réservé à l'administration SOCIALITY." }, 403);
      const query = String(new URL(request.url).searchParams.get("q") || "").trim().toLowerCase().replace(/^@/, "").slice(0, 30);
      let users = [];
      if (query.length >= 2) {
        const result = await client.query(
          `SELECT u.id, u.username, u.display_name, u.avatar_url, u.role, u.identity_updated_at,
                  ${IDENTITY_SELECT}
             FROM public.sociality_users u
            WHERE u.status = 'active'
              AND (u.username ILIKE $1 OR u.display_name ILIKE $1)
            ORDER BY CASE WHEN LOWER(u.username) = $2 THEN 0 ELSE 1 END, u.username ASC
            LIMIT 20`, [`%${query}%`, query],
        );
        users = result.rows.map((row) => ({
          id: String(row.id), username: row.username, displayName: row.display_name || row.username,
          avatarUrl: row.avatar_url || "", role: row.role || "user", ...publicIdentity(row),
        }));
      }
      return json({ ok: true, users, permissions: { canManage: MANAGE_ROLES.has(role), canGrantReserved: role === "super_admin" } });
    });
  } catch (error) {
    console.error("SOCIALITY_IDENTITY_ADMIN_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703"
      ? "Le système SIS n'est pas encore installé. Applique la migration V41 dans Neon."
      : "Le centre d'identité est momentanément indisponible." }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Données d'identité invalides." }, 400); }
  const payload = cleanPayload(body);
  if (!payload) return json({ ok: false, error: "Vérifie le pseudo, la catégorie, l'offre, le statut et les distinctions sélectionnés." }, 400);

  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: "Connexion requise." }, 401);
      const role = normalizeRole(actor.role);
      if (!MANAGE_ROLES.has(role)) return json({ ok: false, error: "Seuls les administrateurs autorisés peuvent modifier les identités." }, 403);
      await client.query("BEGIN");
      try {
        const targetResult = await client.query(
          `SELECT id, username, account_type FROM public.sociality_users WHERE LOWER(username) = $1 AND status = 'active' FOR UPDATE`,
          [payload.username],
        );
        const target = targetResult.rows[0];
        if (!target) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Aucun compte actif ne correspond à ce pseudo." }, 404);
        }
        if (role !== "super_admin" && ((target.account_type || "personal") === "official") !== (payload.accountType === "official")) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Seul le super-administrateur peut promouvoir ou retirer la catégorie Compte officiel." }, 403);
        }

        await client.query(
          `UPDATE public.sociality_users
              SET account_type = $2,
                  subscription_tier = $3,
                  verification_status = $4,
                  identity_updated_at = NOW()
            WHERE id = $1`,
          [target.id, payload.accountType, payload.subscriptionTier, payload.verificationStatus],
        );

        const existing = await client.query(
          `SELECT badge_key FROM public.sociality_user_identity_badges
            WHERE user_id = $1 AND (expires_at IS NULL OR expires_at > NOW())`, [target.id],
        );
        const existingKeys = new Set(existing.rows.map((row) => row.badge_key));
        const nextKeys = new Set(payload.badges);
        if (role !== "super_admin") {
          const reservedChanged = [...RESERVED_BADGES].some((badge) => existingKeys.has(badge) !== nextKeys.has(badge));
          if (reservedChanged) {
            await client.query("ROLLBACK");
            return json({ ok: false, error: "Seul le super-administrateur peut attribuer ou retirer Fondateur, Cofondateur et Compte officiel." }, 403);
          }
        }
        for (const badgeKey of existingKeys) {
          if (!nextKeys.has(badgeKey)) {
            await client.query(`DELETE FROM public.sociality_user_identity_badges WHERE user_id = $1 AND badge_key = $2`, [target.id, badgeKey]);
            await client.query(
              `INSERT INTO public.sociality_identity_audit (actor_id,target_user_id,action,details)
               VALUES ($1,$2,'badge_revoked',$3::jsonb)`, [actor.id, target.id, JSON.stringify({ badge: badgeKey })],
            );
          }
        }
        for (const badgeKey of nextKeys) {
          if (!existingKeys.has(badgeKey)) {
            await client.query(
              `INSERT INTO public.sociality_user_identity_badges (user_id,badge_key,granted_by)
               VALUES ($1,$2,$3) ON CONFLICT (user_id,badge_key) DO UPDATE SET expires_at = NULL`,
              [target.id, badgeKey, actor.id],
            );
            await client.query(
              `INSERT INTO public.sociality_identity_audit (actor_id,target_user_id,action,details)
               VALUES ($1,$2,'badge_granted',$3::jsonb)`, [actor.id, target.id, JSON.stringify({ badge: badgeKey })],
            );
          }
        }
        await client.query(
          `INSERT INTO public.sociality_identity_audit (actor_id,target_user_id,action,details)
           VALUES ($1,$2,'identity_updated',$3::jsonb)`,
          [actor.id, target.id, JSON.stringify({ accountType: payload.accountType, subscriptionTier: payload.subscriptionTier, verificationStatus: payload.verificationStatus, badges: payload.badges })],
        );
        const saved = await client.query(
          `SELECT u.id,u.username,u.display_name,u.avatar_url,u.role,u.identity_updated_at,
                  ${IDENTITY_SELECT}
             FROM public.sociality_users u WHERE u.id = $1 LIMIT 1`, [target.id],
        );
        await client.query("COMMIT");
        const row = saved.rows[0];
        return json({ ok: true, user: {
          id: String(row.id), username: row.username, displayName: row.display_name || row.username,
          avatarUrl: row.avatar_url || "", role: row.role || "user", ...publicIdentity(row),
        } });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_IDENTITY_ADMIN_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703"
      ? "Le système SIS n'est pas encore installé. Applique la migration V41 dans Neon."
      : "La mise à jour d'identité a échoué. Aucune confirmation ne doit être affichée comme réussie." }, 503);
  }
}
