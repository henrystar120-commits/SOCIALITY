import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import {
  MEDIA_POLICIES,
  getSocialityFiles,
  safeMediaExtension,
  baseMediaContentType,
  sameOriginRequest,
} from "../../../../lib/server/sociality-storage.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Informations du fichier invalides." }, 400);
  }

  const kind = String(body?.kind || "asset").trim().toLowerCase();
  const contentType = baseMediaContentType(body?.contentType);
  const filename = String(body?.filename || "fichier").replace(/[\r\n\0]/g, "").slice(0, 180);
  const declaredSize = Number(body?.size);
  const policy = MEDIA_POLICIES[kind];

  if (!policy || !policy.types.includes(contentType)) {
    return json({ ok: false, error: "Type de fichier non autorisé pour cette utilisation." }, 415);
  }
  if (!Number.isSafeInteger(declaredSize) || declaredSize < 1 || declaredSize > policy.maxBytes) {
    return json({ ok: false, error: `Fichier invalide ou trop volumineux. Limite : ${Math.round(policy.maxBytes / 1024 / 1024)} Mo.` }, 413);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const id = randomUUID();
      const extension = safeMediaExtension(contentType);
      const objectKey = `sociality/users/${user.id}/${kind}/${id}.${extension}`;

      await client.query(
        `INSERT INTO sociality_media_assets
           (id, owner_id, provider, storage_key, public_url, media_type, mime_type, file_size,
            object_key, original_name, content_type, byte_size, kind, status)
         VALUES ($1::text, $2::text, 'neon-object-storage', $3, NULL, $8, $5, $6,
                 $3, $4, $5, $6, $7, 'pending')`,
        [id, String(user.id), objectKey, filename, contentType, declaredSize, kind, contentType.split('/')[0]],
      );

      try {
        const upload = await getSocialityFiles().signedUploadUrl(objectKey, {
          expiresIn: 300,
          contentType,
          maxSize: policy.maxBytes,
          minSize: 1,
        });
        return json({ ok: true, mediaId: id, contentType, upload, expiresIn: 300 }, 201);
      } catch (error) {
        await client.query("DELETE FROM sociality_media_assets WHERE id = $1::text AND owner_id = $2::text", [id, String(user.id)]);
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_MEDIA_SIGN_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 300),
    });
    return json({ ok: false, error: "Impossible de préparer l'envoi vers Neon Object Storage." }, 503);
  }
}
