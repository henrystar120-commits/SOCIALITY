import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { putMediaObject, safeFileName, deleteMediaObject } from "../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 3 * 1024 * 1024;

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
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 64 * 1024) return json({ ok: false, error: "L'image dépasse la limite de 3 Mo." }, 413);
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Formulaire d'importation invalide." }, 400); }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") return json({ ok: false, error: "Sélectionne une image à importer." }, 400);
  if (!Number.isFinite(file.size) || file.size < 16 || file.size > MAX_BYTES) return json({ ok: false, error: "L'image doit peser entre 16 octets et 3 Mo." }, 413);
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return json({ ok: false, error: "Lecture de l'image impossible." }, 400); }
  const mimeType = detectImageType(bytes);
  if (bytes.byteLength !== file.size || !mimeType) return json({ ok: false, error: "Le contenu du fichier ne correspond pas à une image JPG, PNG ou WebP valide." }, 415);

  let uploadedKey = null;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise pour synchroniser un fond." }, 401);
      const mediaId = randomUUID();
      const key = `wallpapers/${String(user.id)}/${mediaId}-${safeFileName(file.name)}`;
      const stored = await putMediaObject({ key, bytes, mimeType, metadata: { ownerId: user.id, mediaId, purpose: "wallpaper" } });
      uploadedKey = key;
      await client.query("BEGIN");
      try {
        const account = await client.query("SELECT id FROM sociality_users WHERE id=$1 FOR UPDATE", [user.id]);
        if (!account.rows.length) { await client.query("ROLLBACK"); await deleteMediaObject(key).catch(() => {}); uploadedKey = null; return json({ ok: false, error: "Compte introuvable." }, 404); }
        const usage = await client.query("SELECT COUNT(*)::int AS total FROM sociality_user_media WHERE owner_id=$1", [String(user.id)]);
        if (Number(usage.rows[0]?.total || 0) >= 12) { await client.query("ROLLBACK"); await deleteMediaObject(key).catch(() => {}); uploadedKey = null; return json({ ok: false, error: "Tu as atteint la limite de 12 fonds synchronisés. Supprime un fond inutilisé depuis la bibliothèque avant d'en ajouter un autre." }, 409); }
        await client.query(
          `INSERT INTO sociality_user_media
             (id,owner_id,mime_type,media_data,size_bytes,storage_provider,storage_key,etag)
           VALUES ($1,$2,$3,NULL,$4,'r2',$5,$6)`,
          [mediaId, String(user.id), mimeType, bytes.byteLength, key, stored.etag],
        );
        await client.query("COMMIT");
        uploadedKey = null;
        return json({ ok: true, mediaId, mimeType, sizeBytes: bytes.byteLength, storageProvider: "r2" }, 201);
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    if (uploadedKey) await deleteMediaObject(uploadedKey).catch(() => {});
    const code = error?.code || "UNKNOWN";
    console.error("SOCIALITY_WALLPAPER_UPLOAD_FAILED", { code });
    return json({ ok: false, error: code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Enregistrement du fond impossible. Vérifie Neon et le stockage objet SOCIALITY_MEDIA.", code }, 503);
  }
}
