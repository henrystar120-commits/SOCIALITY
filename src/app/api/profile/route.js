import { db, json, currentUser, safeUser } from "../../../lib/server/sociality.js";
import { isUuid } from "../../../lib/server/sociality-storage.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      return user
        ? json({ ok: true, user: safeUser(user) })
        : json({ ok: false, error: "Connexion requise." }, 401);
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_READ_FAILED", error?.code || error?.message || "UNKNOWN");
    return json({ ok: false, error: "Profil indisponible." }, 503);
  }
}

export async function PATCH(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Données de profil invalides." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const name = body.displayName === undefined ? user.display_name : String(body.displayName).trim();
      const bio = body.bio === undefined ? user.bio : String(body.bio).trim();
      const username = body.username === undefined ? user.username : String(body.username).trim().toLowerCase();
      if (!name || name.length > 60 || String(bio || "").length > 500 || !/^[a-z0-9_.]{3,24}$/.test(username || "")) {
        return json({ ok: false, error: "Profil invalide." }, 400);
      }

      let avatarUrl = user.avatar_url || null;
      let bannerUrl = user.profile_banner_url || null;

      if (Object.prototype.hasOwnProperty.call(body, "avatarMediaId")) {
        if (body.avatarMediaId === null || body.avatarMediaId === "") {
          avatarUrl = null;
        } else {
          const id = String(body.avatarMediaId);
          if (!isUuid(id)) return json({ ok: false, error: "Photo de profil invalide." }, 400);
          const asset = await client.query(
            `SELECT 1 FROM sociality_media_assets
              WHERE id=$1::text AND owner_id=$2::text AND status='ready' AND kind='avatar'`,
            [id, String(user.id)],
          );
          if (!asset.rows.length) return json({ ok: false, error: "Cette photo n'appartient pas à ton compte." }, 403);
          avatarUrl = `/api/media/${id}`;
        }
      }

      if (Object.prototype.hasOwnProperty.call(body, "profileBannerMediaId")) {
        if (body.profileBannerMediaId === null || body.profileBannerMediaId === "") {
          bannerUrl = null;
        } else {
          const id = String(body.profileBannerMediaId);
          if (!isUuid(id)) return json({ ok: false, error: "Bannière invalide." }, 400);
          const asset = await client.query(
            `SELECT 1 FROM sociality_media_assets
              WHERE id=$1::text AND owner_id=$2::text AND status='ready' AND kind='banner'`,
            [id, String(user.id)],
          );
          if (!asset.rows.length) return json({ ok: false, error: "Cette bannière n'appartient pas à ton compte." }, 403);
          bannerUrl = `/api/media/${id}`;
        }
      }

      const result = await client.query(
        `UPDATE sociality_users
            SET display_name=$1, bio=$2, username=$3,
                avatar_url=$4, profile_banner_url=$5, updated_at=NOW()
          WHERE id=$6
          RETURNING id,email,username,display_name,avatar_url,profile_banner_url,bio,role,status,created_at`,
        [name, bio, username, avatarUrl, bannerUrl, user.id],
      );
      return json({ ok: true, user: safeUser(result.rows[0]) });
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
