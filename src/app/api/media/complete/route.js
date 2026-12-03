import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { getSocialityFiles, MEDIA_POLICIES, isUuid, sameOriginRequest } from "../../../../lib/server/sociality-storage.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Confirmation de fichier invalide." }, 400);
  }
  const mediaId = String(body?.mediaId || "");
  if (!isUuid(mediaId)) return json({ ok: false, error: "Identifiant média invalide." }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const result = await client.query(
        `SELECT id, object_key, content_type, kind, status
           FROM sociality_media_assets
          WHERE id = $1::text AND owner_id = $2::text
          LIMIT 1`,
        [mediaId, String(user.id)],
      );
      const asset = result.rows[0];
      if (!asset) return json({ ok: false, error: "Fichier introuvable." }, 404);
      if (asset.status === "ready") {
        return json({ ok: true, media: { id: mediaId, url: `/api/media/${mediaId}`, contentType: asset.content_type } });
      }
      if (asset.status !== "pending") return json({ ok: false, error: "Cet envoi ne peut plus être confirmé." }, 409);

      const info = await getSocialityFiles().head(asset.object_key);
      const policy = MEDIA_POLICIES[asset.kind];
      if (!policy || !policy.types.includes(info.contentType) || info.contentType !== asset.content_type || !Number.isSafeInteger(info.size) || info.size < 1 || info.size > policy.maxBytes) {
        await client.query(
          "UPDATE sociality_media_assets SET status='failed' WHERE id=$1::text AND owner_id=$2::text",
          [mediaId, String(user.id)],
        );
        await getSocialityFiles().delete(asset.object_key).catch(() => {});
        return json({ ok: false, error: "Le fichier envoyé ne correspond pas aux limites autorisées." }, 415);
      }

      await client.query(
        `UPDATE sociality_media_assets
            SET status='ready', byte_size=$1, file_size=$1, uploaded_at=NOW()
          WHERE id=$2::text AND owner_id=$3::text`,
        [info.size, mediaId, String(user.id)],
      );

      return json({ ok: true, media: { id: mediaId, url: `/api/media/${mediaId}`, contentType: info.contentType, size: info.size } });
    });
  } catch (error) {
    console.error("SOCIALITY_MEDIA_COMPLETE_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 300),
    });
    return json({ ok: false, error: "La confirmation du fichier sur Neon a échoué." }, 503);
  }
}
