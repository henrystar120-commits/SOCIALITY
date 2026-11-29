import { db, json, currentUser, safeUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-f]{6}$/i;
const cleanProfileCustomization = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    layout: ["classic", "spotlight", "minimal"].includes(value.layout) ? value.layout : "classic",
    surface: ["soft", "glass", "graphite"].includes(value.surface) ? value.surface : "soft",
    accent: typeof value.accent === "string" && HEX.test(value.accent) ? value.accent.toLowerCase() : "#8f8f8f",
    showBio: value.showBio !== false,
    showStats: value.showStats !== false,
  };
};
const withCustomization = (user, customization) => ({
  ...safeUser(user),
  profileCustomization: cleanProfileCustomization(customization) || {
    layout: "classic", surface: "soft", accent: "#8f8f8f", showBio: true, showStats: true,
  },
});

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      let customization = {};
      try {
        const result = await client.query(
          "SELECT profile_customization FROM sociality_users WHERE id = $1 LIMIT 1",
          [user.id],
        );
        customization = result.rows[0]?.profile_customization || {};
      } catch (error) {
        if (error?.code !== "42703") throw error;
      }
      return json({
        ok: true,
        user: withCustomization(user, customization),
        profileCustomizationConfigured: Boolean(customization && Object.keys(customization).length),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703"
      ? "La migration V27 du profil doit être appliquée dans Neon."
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
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Données de profil invalides." }, 400);
  }

  const hasCustomization = Object.prototype.hasOwnProperty.call(body, "profileCustomization");
  const profileCustomization = hasCustomization ? cleanProfileCustomization(body.profileCustomization) : null;
  if (hasCustomization && !profileCustomization) {
    return json({ ok: false, error: "Personnalisation du profil invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const displayName = body.displayName === undefined ? user.display_name : String(body.displayName).trim();
      const bio = body.bio === undefined ? user.bio : String(body.bio).trim();
      const username = body.username === undefined ? user.username : String(body.username).trim().toLowerCase();
      if (!displayName || displayName.length > 60 || String(bio || "").length > 500 || !/^[a-z0-9_.]{3,24}$/.test(username || "")) {
        return json({ ok: false, error: "Profil invalide." }, 400);
      }
      let result;
      try {
        result = await client.query(
          `UPDATE sociality_users
              SET display_name = $1,
                  bio = $2,
                  username = $3,
                  profile_customization = CASE WHEN $4::jsonb IS NULL THEN profile_customization ELSE $4::jsonb END,
                  updated_at = NOW()
            WHERE id = $5
            RETURNING id, email, username, display_name, avatar_url, bio, role, status, created_at, profile_customization`,
          [displayName, bio, username, hasCustomization ? JSON.stringify(profileCustomization) : null, user.id],
        );
      } catch (error) {
        if (error?.code !== "42703" || hasCustomization) throw error;
        result = await client.query(
          `UPDATE sociality_users SET display_name = $1, bio = $2, username = $3, updated_at = NOW()
            WHERE id = $4
            RETURNING id, email, username, display_name, avatar_url, bio, role, status, created_at`,
          [displayName, bio, username, user.id],
        );
      }
      if (!result.rows[0]) return json({ ok: false, error: "Compte introuvable." }, 404);
      const updated = result.rows[0];
      return json({ ok: true, user: withCustomization(updated, updated.profile_customization) });
    });
  } catch (error) {
    if (error?.code === "23505") return json({ ok: false, error: "Pseudo déjà utilisé." }, 409);
    console.error("SOCIALITY_PROFILE_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703"
      ? "La migration V27 du profil doit être appliquée dans Neon."
      : "Modification impossible." }, 503);
  }
}
