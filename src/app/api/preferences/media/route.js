import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function matchesSignature(type, bytes) {
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((value, index) => bytes[index] === value);
  if (type === "image/webp") return bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function POST(request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BYTES + 64 * 1024) {
    return json({ ok: false, error: "L'image dépasse la limite de 3 Mo." }, 413);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "Formulaire d'importation invalide." }, 400);
  }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return json({ ok: false, error: "Sélectionne une image à importer." }, 400);
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return json({ ok: false, error: "Formats acceptés : JPG, PNG et WebP." }, 415);
  }
  if (!Number.isFinite(file.size) || file.size < 16 || file.size > MAX_BYTES) {
    return json({ ok: false, error: "L'image doit peser entre 16 octets et 3 Mo." }, 413);
  }

  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return json({ ok: false, error: "Lecture de l'image impossible." }, 400);
  }
  if (bytes.byteLength !== file.size || !matchesSignature(file.type, bytes)) {
    return json({ ok: false, error: "Le contenu du fichier ne correspond pas à une image valide." }, 415);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise pour synchroniser un fond." }, 401);

      await client.query("BEGIN");
      try {
        // Serialize uploads for this account so concurrent requests cannot bypass the quota.
        const account = await client.query(
          `SELECT id FROM sociality_users WHERE id = $1 FOR UPDATE`,
          [user.id],
        );
        if (!account.rows[0]) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Compte introuvable." }, 404);
        }
        const usage = await client.query(
          `SELECT COUNT(*)::int AS total FROM sociality_user_media WHERE owner_id = $1`,
          [String(user.id)],
        );
        if (Number(usage.rows[0]?.total || 0) >= 12) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Tu as atteint la limite de 12 fonds synchronisés. Supprime un fond inutilisé depuis la bibliothèque avant d'en ajouter un autre." }, 409);
        }

        const mediaId = randomUUID();
        await client.query(
          `INSERT INTO sociality_user_media (id, owner_id, mime_type, media_data, size_bytes)
           VALUES ($1, $2, $3, $4, $5)`,
          [mediaId, String(user.id), file.type, Buffer.from(bytes), bytes.byteLength],
        );
        await client.query("COMMIT");
        return json({ ok: true, mediaId, mimeType: file.type, sizeBytes: bytes.byteLength });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_WALLPAPER_UPLOAD_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01"
      ? "Le stockage privé des fonds doit être initialisé avec la migration V29."
      : "Enregistrement du fond impossible pour le moment." }, 503);
  }
}
