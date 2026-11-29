import { db, json, currentUser, safeUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-f]{6}$/i;
const SECTION_KEYS = new Set(["posts", "highlights", "about", "collections"]);
const DEFAULT_CUSTOMIZATION = {
  layout: "classic", surface: "soft", accent: "#8f8f8f", showBio: true, showStats: true,
  avatarCrop: { x: 50, y: 50, scale: 100 },
  bannerCrop: { x: 50, y: 50, scale: 100 },
};

function isObject(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }

function cleanCrop(value) {
  const source = isObject(value) ? value : {};
  const clamp = (input, min, max, fallback) => Number.isFinite(Number(input)) ? Math.min(max, Math.max(min, Number(input))) : fallback;
  return { x: clamp(source.x, 0, 100, 50), y: clamp(source.y, 0, 100, 50), scale: clamp(source.scale, 100, 160, 100) };
}

function cleanProfileCustomization(value) {
  if (!isObject(value)) return null;
  return {
    layout: ["classic", "spotlight", "minimal"].includes(value.layout) ? value.layout : "classic",
    surface: ["soft", "glass", "graphite"].includes(value.surface) ? value.surface : "soft",
    accent: typeof value.accent === "string" && HEX.test(value.accent) ? value.accent.toLowerCase() : "#8f8f8f",
    showBio: value.showBio !== false,
    showStats: value.showStats !== false,
    avatarCrop: cleanCrop(value.avatarCrop),
    bannerCrop: cleanCrop(value.bannerCrop),
  };
}

function cleanProfileLinks(value) {
  if (!Array.isArray(value) || value.length > 5) return null;
  const links = [];
  for (const candidate of value) {
    if (!isObject(candidate)) continue;
    const label = String(candidate.label || "Lien").trim().replace(/[<>]/g, "").slice(0, 28);
    const rawUrl = String(candidate.url || "").trim();
    if (!rawUrl) continue;
    if (rawUrl.length > 300) return null;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return null;
      links.push({ label: label || parsed.hostname, url: parsed.toString() });
    } catch {
      return null;
    }
  }
  return links;
}

function cleanProfileSections(value) {
  if (!Array.isArray(value)) return null;
  const seen = new Set();
  return value.slice(0, 4).flatMap((candidate, index) => {
    if (!isObject(candidate) || !SECTION_KEYS.has(candidate.key) || seen.has(candidate.key)) return [];
    seen.add(candidate.key);
    return [{ key: candidate.key, visible: candidate.visible !== false, order: index }];
  });
}

function withProfileData(user, row = {}) {
  const bannerId = String(row.profile_banner_media_id || "");
  return {
    ...safeUser(user),
    profileCustomization: cleanProfileCustomization(row.profile_customization) || DEFAULT_CUSTOMIZATION,
    bannerUrl: bannerId ? `/api/profile/media/${encodeURIComponent(bannerId)}` : "",
    profileLinks: cleanProfileLinks(row.profile_links) || [],
    profileSections: cleanProfileSections(row.profile_sections) || [
      { key: "posts", visible: true, order: 0 },
      { key: "highlights", visible: true, order: 1 },
    ],
  };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT profile_customization, profile_banner_media_id, profile_links, profile_sections
           FROM sociality_users WHERE id = $1 LIMIT 1`,
        [user.id],
      );
      const row = result.rows[0];
      if (!row) return json({ ok: false, error: "Compte introuvable." }, 404);
      return json({
        ok: true,
        user: withProfileData(user, row),
        profileCustomizationConfigured: Boolean(row.profile_customization && Object.keys(row.profile_customization).length),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703"
      ? "La migration consolidée V35 des profils doit être appliquée dans Neon."
      : "Profil indisponible." }, 503);
  }
}

export async function PATCH(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Données de profil invalides." }, 400);
  }
  if (!isObject(body)) return json({ ok: false, error: "Données de profil invalides." }, 400);

  const hasCustomization = Object.prototype.hasOwnProperty.call(body, "profileCustomization");
  const hasLinks = Object.prototype.hasOwnProperty.call(body, "profileLinks");
  const hasSections = Object.prototype.hasOwnProperty.call(body, "profileSections");
  const profileCustomization = hasCustomization ? cleanProfileCustomization(body.profileCustomization) : null;
  const profileLinks = hasLinks ? cleanProfileLinks(body.profileLinks) : null;
  const profileSections = hasSections ? cleanProfileSections(body.profileSections) : null;
  if (hasCustomization && !profileCustomization) return json({ ok: false, error: "Personnalisation du profil invalide." }, 400);
  if (hasLinks && !profileLinks) return json({ ok: false, error: "Liste de liens invalide." }, 400);
  if (hasSections && !profileSections) return json({ ok: false, error: "Organisation des sections invalide." }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const displayName = body.displayName === undefined ? (user.display_name || user.displayName) : String(body.displayName).trim();
      const bio = body.bio === undefined ? (user.bio || "") : String(body.bio).trim();
      const username = body.username === undefined ? user.username : String(body.username).trim().toLowerCase();
      if (!displayName || displayName.length > 60 || String(bio || "").length > 500 || !/^[a-z0-9_.]{3,24}$/.test(username || "")) {
        return json({ ok: false, error: "Profil invalide." }, 400);
      }

      const result = await client.query(
        `UPDATE sociality_users
            SET display_name = $1,
                bio = $2,
                username = $3,
                profile_customization = CASE WHEN $4::jsonb IS NULL THEN profile_customization ELSE $4::jsonb END,
                profile_links = CASE WHEN $5::jsonb IS NULL THEN profile_links ELSE $5::jsonb END,
                profile_sections = CASE WHEN $6::jsonb IS NULL THEN profile_sections ELSE $6::jsonb END,
                updated_at = NOW()
          WHERE id = $7
          RETURNING id, email, username, display_name, avatar_url, bio, role, status, created_at,
                    profile_customization, profile_banner_media_id, profile_links, profile_sections`,
        [
          displayName,
          bio,
          username,
          hasCustomization ? JSON.stringify(profileCustomization) : null,
          hasLinks ? JSON.stringify(profileLinks) : null,
          hasSections ? JSON.stringify(profileSections) : null,
          user.id,
        ],
      );
      if (!result.rows[0]) return json({ ok: false, error: "Compte introuvable." }, 404);
      return json({ ok: true, user: withProfileData(result.rows[0], result.rows[0]) });
    });
  } catch (error) {
    if (error?.code === "23505") return json({ ok: false, error: "Pseudo déjà utilisé." }, 409);
    console.error("SOCIALITY_PROFILE_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703"
      ? "La migration consolidée V35 des profils doit être appliquée dans Neon."
      : "Modification impossible." }, 503);
  }
}
