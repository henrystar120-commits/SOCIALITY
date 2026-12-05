import { db, json, currentUser, safeUser } from "../../../lib/server/sociality.js";
import { isUuid, sameOriginRequest } from "../../../lib/server/sociality-storage.js";
import { ACCOUNT_TYPE_KEYS } from "../../../lib/sociality-identity.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isObject(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}
function cleanCustomization(value) {
  const source = isObject(value) ? value : {};
  const crop = (input) => ({ x: clamp(input?.x, 0, 100, 50), y: clamp(input?.y, 0, 100, 50), scale: clamp(input?.scale, 100, 160, 100) });
  return {
    layout: ["classic", "spotlight", "minimal"].includes(source.layout) ? source.layout : "classic",
    surface: ["soft", "glass", "graphite"].includes(source.surface) ? source.surface : "soft",
    accent: typeof source.accent === "string" && /^#[0-9a-f]{6}$/i.test(source.accent) ? source.accent.toLowerCase() : "#8f8f8f",
    showBio: source.showBio !== false,
    showStats: source.showStats !== false,
    avatarCrop: crop(source.avatarCrop),
    bannerCrop: crop(source.bannerCrop),
  };
}
function cleanPublicLinks(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 5).flatMap((entry) => {
    if (!isObject(entry)) return [];
    try {
      const url = new URL(String(entry.url || ""));
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return [];
      const label = String(entry.label || "Lien").replace(/[<>]/g, "").trim().slice(0, 28) || url.hostname;
      return [{ label, url: url.toString() }];
    } catch { return []; }
  });
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      return user
        ? json({ ok: true, profileCustomizationConfigured: true, user: safeUser(user) })
        : json({ ok: false, error: "Connexion requise." }, 401);
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_READ_FAILED", error?.code || error?.message || "UNKNOWN");
    return json({ ok: false, error: "Profil indisponible." }, 503);
  }
}

export async function PATCH(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Données de profil invalides." }, 400); }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const name = body.displayName === undefined ? user.display_name : String(body.displayName).trim();
      const bio = body.bio === undefined ? user.bio : String(body.bio).trim();
      const pronouns = body.pronouns === undefined ? (user.pronouns || "") : String(body.pronouns).trim();
      const birthday = body.birthday === undefined ? (user.birthday ? String(user.birthday).slice(0, 10) : "") : String(body.birthday).trim();
      const username = body.username === undefined ? user.username : String(body.username).trim().toLowerCase();
      const accountType = body.accountType === undefined ? (user.account_type || "personal") : String(body.accountType).trim();
      const profileLinks = body.profileLinks === undefined ? (user.profile_links || []) : cleanPublicLinks(body.profileLinks);
      const profileCustomization = body.profileCustomization === undefined ? cleanCustomization(user.profile_customization) : cleanCustomization(body.profileCustomization);
      const isPrivate = body.isPrivate === undefined ? user.is_private === true : body.isPrivate === true;
      const onboardingCompletedAt = user.onboarding_completed_at || (body.onboardingCompleted === true ? new Date() : null);
      const normalizedRole = String(user.role || "").toLowerCase().replace(/[\s-]+/g, "_");
      const isSuperAdmin = normalizedRole === "super_admin" || normalizedRole === "superadmin";

      const birthdayValid = !birthday || ( /^\d{4}-\d{2}-\d{2}$/.test(birthday) && !Number.isNaN(Date.parse(`${birthday}T00:00:00Z`)) && new Date(`${birthday}T00:00:00Z`).toISOString().slice(0, 10) === birthday && birthday <= new Date().toISOString().slice(0, 10) );
      if (!name || name.length > 60 || String(bio || "").length > 500 || pronouns.length > 40 || !birthdayValid || !/^[a-z0-9_.]{3,24}$/.test(username || "") || !ACCOUNT_TYPE_KEYS.has(accountType)) {
        return json({ ok: false, error: "Profil invalide. Vérifie notamment les pronoms et la date facultative." }, 400);
      }
      if (!isSuperAdmin && ((user.account_type || "personal") === "official") !== (accountType === "official")) {
        return json({ ok: false, error: "Le type de compte officiel doit être attribué ou retiré par un Super-Admin." }, 403);
      }
      let avatarUrl = user.avatar_url || null;
      let bannerMediaId = user.profile_banner_media_id || null;

      // Media IDs must belong to this account and match the requested media kind.
      if (Object.prototype.hasOwnProperty.call(body, "avatarMediaId")) {
        if (body.avatarMediaId === null || body.avatarMediaId === "") avatarUrl = null;
        else {
          const id = String(body.avatarMediaId);
          if (!isUuid(id)) return json({ ok: false, error: "Photo de profil invalide." }, 400);
          const asset = await client.query(
            `SELECT 1 FROM public.sociality_profile_media
              WHERE id=$1::text AND owner_id=$2::text AND kind='avatar'`, [id, String(user.id)],
          );
          if (!asset.rows.length) return json({ ok: false, error: "Cette photo n'appartient pas à ton compte." }, 403);
          avatarUrl = `/api/profile/media/${id}`;
        }
      }
      if (Object.prototype.hasOwnProperty.call(body, "profileBannerMediaId")) {
        if (body.profileBannerMediaId === null || body.profileBannerMediaId === "") bannerMediaId = null;
        else {
          const id = String(body.profileBannerMediaId);
          if (!isUuid(id)) return json({ ok: false, error: "Bannière invalide." }, 400);
          const asset = await client.query(
            `SELECT 1 FROM public.sociality_profile_media
              WHERE id=$1::text AND owner_id=$2::text AND kind='banner'`, [id, String(user.id)],
          );
          if (!asset.rows.length) return json({ ok: false, error: "Cette bannière n'appartient pas à ton compte." }, 403);
          bannerMediaId = id;
        }
      }

      await client.query(
        `UPDATE public.sociality_users
            SET display_name=$1, bio=$2, username=$3, account_type=$4,
                profile_links=$5::jsonb, profile_customization=$6::jsonb,
                avatar_url=$7, profile_banner_media_id=$8, is_private=$9,
                pronouns=$10, birthday=$11::date,
                onboarding_completed_at=$12, updated_at=NOW(), identity_updated_at=NOW()
          WHERE id=$13`,
        [name, bio, username, accountType, JSON.stringify(profileLinks), JSON.stringify(profileCustomization), avatarUrl, bannerMediaId, isPrivate, pronouns || null, birthday || null, onboardingCompletedAt, user.id],
      );
      const updatedUser = await currentUser(request, client);
      return json({ ok: true, profileCustomizationConfigured: true, user: safeUser(updatedUser) });
    });
  } catch (error) {
    if (error?.code === "23505") return json({ ok: false, error: "Pseudo déjà utilisé." }, 409);
    console.error("SOCIALITY_PROFILE_UPDATE_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 250),
    });
    return json({ ok: false, error: "Modification impossible." }, 503);
  }
}
