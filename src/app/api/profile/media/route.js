import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { deleteMediaObject, putMediaObject, safeFileName } from "../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = { avatar: 4_700_000, banner: 5_000_000 };

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function detectImageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => bytes[i] === v)) return "image/png";
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0,4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8,12)).toString("ascii") === "WEBP") return "image/webp";
  return "";
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BYTES.banner + 96 * 1024) return json({ ok: false, error: "Le fichier dépasse la taille maximale de 5 Mo." }, 413);

  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Formulaire d'image invalide." }, 400); }
  const kind = String(form.get("kind") || "");
  const file = form.get("file");
  if (kind !== "avatar" && kind !== "banner") return json({ ok: false, error: "Type de média de profil invalide." }, 400);
  if (!file || typeof file.arrayBuffer !== "function") return json({ ok: false, error: "Sélectionne une image avant de valider." }, 400);
  if (!Number.isFinite(file.size) || file.size < 16 || file.size > MAX_BYTES[kind]) return json({ ok: false, error: "L'image dépasse la limite autorisée pour ce média de profil." }, 413);

  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return json({ ok: false, error: "Lecture de l'image impossible. Réimporte le fichier." }, 400); }
  if (bytes.byteLength !== file.size) return json({ ok: false, error: "Le fichier image est incomplet. Réessaie de l'importer." }, 400);
  const mimeType = detectImageType(bytes);
  if (!mimeType) return json({ ok: false, error: "Le contenu n'est pas une image JPG, PNG ou WebP valide." }, 415);

  let uploadedKey = null;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Ta session a expiré. Reconnecte-toi puis réessaie." }, 401);
      const mediaId = randomUUID();
      const key = `profile/${String(user.id)}/${kind}/${mediaId}-${safeFileName(file.name)}`;
      const stored = await putMediaObject({ key, bytes, mimeType, metadata: { ownerId: user.id, kind, mediaId } });
      uploadedKey = key;
      let previousKey = null;
      await client.query("BEGIN");
      try {
        const owner = await client.query("SELECT id FROM sociality_users WHERE id = $1 FOR UPDATE", [user.id]);
        if (!owner.rows.length) {
          await client.query("ROLLBACK");
          await deleteMediaObject(key).catch(() => {});
          uploadedKey = null;
          return json({ ok: false, error: "Compte SOCIALITY introuvable." }, 404);
        }
        const previous = await client.query(
          "SELECT storage_provider, storage_key FROM sociality_profile_media WHERE owner_id=$1 AND kind=$2 FOR UPDATE",
          [String(user.id), kind],
        );
        if (previous.rows[0]?.storage_provider === "r2") previousKey = previous.rows[0].storage_key || null;
        await client.query(
          `INSERT INTO sociality_profile_media
             (id, owner_id, kind, mime_type, media_data, size_bytes, storage_provider, storage_key, etag)
           VALUES ($1,$2,$3,$4,NULL,$5,'r2',$6,$7)
           ON CONFLICT (owner_id, kind) DO UPDATE SET
             id=EXCLUDED.id, mime_type=EXCLUDED.mime_type, media_data=NULL,
             size_bytes=EXCLUDED.size_bytes, storage_provider='r2', storage_key=EXCLUDED.storage_key,
             etag=EXCLUDED.etag, created_at=NOW()`,
          [mediaId, String(user.id), kind, mimeType, bytes.byteLength, key, stored.etag],
        );
        if (kind === "avatar") {
          await client.query("UPDATE sociality_users SET avatar_url=$1, updated_at=NOW() WHERE id=$2", [`/api/profile/media/${mediaId}`, user.id]);
        } else {
          await client.query("UPDATE sociality_users SET profile_banner_media_id=$1, updated_at=NOW() WHERE id=$2", [mediaId, user.id]);
        }
        await client.query("COMMIT");
        uploadedKey = null;
        if (previousKey && previousKey !== key) await deleteMediaObject(previousKey).catch((error) => console.error("SOCIALITY_PROFILE_OLD_OBJECT_CLEANUP_FAILED", { code: error?.code || "UNKNOWN" }));
        return json({ ok: true, mediaId, kind, url: `/api/profile/media/${mediaId}?v=${Date.now()}`, mimeType, sizeBytes: bytes.byteLength, storageProvider: "r2" }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    if (uploadedKey) await deleteMediaObject(uploadedKey).catch(() => {});
    const code = error?.code || "UNKNOWN";
    console.error("SOCIALITY_PROFILE_MEDIA_UPLOAD_FAILED", { code });
    if (code === "MEDIA_STORAGE_NOT_CONFIGURED") return json({ ok: false, error: error.message, code }, 503);
    if (code === "42P01" || code === "42703") return json({ ok: false, error: "Le schéma des médias de profil est incomplet dans Neon. Vérifie les colonnes storage_provider, storage_key et etag de V35.", code }, 503);
    return json({ ok: false, error: "Le serveur n'a pas confirmé l'enregistrement du média. Aucun changement de profil n'a été validé.", code }, 503);
  }
}

export async function DELETE(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const kind = new URL(request.url).searchParams.get("kind");
  if (kind !== "avatar" && kind !== "banner") return json({ ok: false, error: "Type de média invalide." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      let oldKey = null;
      try {
        const old = await client.query("SELECT storage_provider,storage_key FROM sociality_profile_media WHERE owner_id=$1 AND kind=$2 FOR UPDATE", [String(user.id), kind]);
        if (old.rows[0]?.storage_provider === "r2") oldKey = old.rows[0].storage_key || null;
        await client.query("DELETE FROM sociality_profile_media WHERE owner_id=$1 AND kind=$2", [String(user.id), kind]);
        if (kind === "avatar") await client.query("UPDATE sociality_users SET avatar_url=NULL, updated_at=NOW() WHERE id=$1", [user.id]);
        else await client.query("UPDATE sociality_users SET profile_banner_media_id=NULL, updated_at=NOW() WHERE id=$1", [user.id]);
        await client.query("COMMIT");
        if (oldKey) await deleteMediaObject(oldKey).catch((error) => console.error("SOCIALITY_PROFILE_OBJECT_DELETE_FAILED", { code: error?.code || "UNKNOWN" }));
        return json({ ok: true, kind, removed: true });
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_MEDIA_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression du média de profil impossible." }, 503);
  }
}
