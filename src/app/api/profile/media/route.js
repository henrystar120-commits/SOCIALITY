import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const LIMITS = { avatar: 2 * 1024 * 1024, banner: 5 * 1024 * 1024 };

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

function matchesSignature(type, bytes) {
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
  if (type === "image/webp") return bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > LIMITS.banner + 64 * 1024) {
    return json({ ok: false, error: "Le fichier dépasse la taille maximale autorisée." }, 413);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "Formulaire d'image invalide." }, 400);
  }

  const kind = form.get("kind");
  const file = form.get("file");
  if (kind !== "avatar" && kind !== "banner") return json({ ok: false, error: "Type de média de profil invalide." }, 400);
  if (!file || typeof file.arrayBuffer !== "function") return json({ ok: false, error: "Sélectionne une image." }, 400);
  if (!IMAGE_TYPES.has(file.type)) return json({ ok: false, error: "Formats acceptés : JPG, PNG et WebP." }, 415);
  if (!Number.isFinite(file.size) || file.size < 16 || file.size > LIMITS[kind]) {
    return json({ ok: false, error: kind === "avatar" ? "La photo de profil doit faire 2 Mo maximum." : "La bannière doit faire 5 Mo maximum." }, 413);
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
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      try {
        const owner = await client.query("SELECT id FROM sociality_users WHERE id = $1 FOR UPDATE", [user.id]);
        if (!owner.rows[0]) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Compte introuvable." }, 404);
        }

        const mediaId = randomUUID();
        await client.query(
          `INSERT INTO sociality_profile_media (id, owner_id, kind, mime_type, media_data, size_bytes)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (owner_id, kind) DO UPDATE SET
             id = EXCLUDED.id,
             mime_type = EXCLUDED.mime_type,
             media_data = EXCLUDED.media_data,
             size_bytes = EXCLUDED.size_bytes,
             created_at = NOW()`,
          [mediaId, String(user.id), kind, file.type, Buffer.from(bytes), bytes.byteLength],
        );

        if (kind === "avatar") {
          await client.query("UPDATE sociality_users SET avatar_url = $1, updated_at = NOW() WHERE id = $2", [`/api/profile/media/${mediaId}`, user.id]);
        } else {
          await client.query("UPDATE sociality_users SET profile_banner_media_id = $1, updated_at = NOW() WHERE id = $2", [mediaId, user.id]);
        }
        await client.query("COMMIT");
        return json({ ok: true, mediaId, kind, url: `/api/profile/media/${mediaId}`, mimeType: file.type, sizeBytes: bytes.byteLength }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_MEDIA_UPLOAD_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703"
      ? "La migration V31 des médias de profil doit être appliquée dans Neon."
      : "Enregistrement de l'image de profil impossible." }, 503);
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
      try {
        await client.query("DELETE FROM sociality_profile_media WHERE owner_id = $1 AND kind = $2", [String(user.id), kind]);
        if (kind === "avatar") await client.query("UPDATE sociality_users SET avatar_url = NULL, updated_at = NOW() WHERE id = $1", [user.id]);
        else await client.query("UPDATE sociality_users SET profile_banner_media_id = NULL, updated_at = NOW() WHERE id = $1", [user.id]);
        await client.query("COMMIT");
        return json({ ok: true, kind, removed: true });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_MEDIA_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression du média de profil impossible." }, 503);
  }
}
