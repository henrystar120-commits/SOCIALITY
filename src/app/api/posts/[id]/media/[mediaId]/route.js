import { db, json, currentUser } from "../../../../../../lib/server/sociality.js";
import {
  createPostMediaUploadTicket,
  createPresignedMediaUpload,
  deleteMediaObject,
  safeFileName,
  verifyPostMediaUploadTicket,
  waitForUploadedMediaObject,
} from "../../../../../../lib/server/sociality-media.js";
import { randomUUID } from "node:crypto";
import { canonicalSocialityPostId } from "../../../../../../lib/server/sociality-post-ids.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function routeError(error) {
  return json({
    ok: false,
    error: error?.message || "La retouche n'a pas pu être enregistrée.",
    code: error?.code || "PHOTO_EDIT_FAILED",
  }, Number.isInteger(error?.status) ? error.status : 503);
}

export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée.", code: "ORIGIN_FORBIDDEN" }, 403);
  const { id, mediaId } = await context.params;
  const postId = canonicalSocialityPostId(id);
  const targetMediaId = String(mediaId || "");
  if (!UUID_RE.test(postId) || !UUID_RE.test(targetMediaId)) {
    return json({ ok: false, error: "Identifiant de publication ou de photo invalide.", code: "PHOTO_EDIT_ID_INVALID" }, 400);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Requête de retouche invalide.", code: "PHOTO_EDIT_BODY_INVALID" }, 400); }

  try {
    const user = await db((client) => currentUser(request, client));
    if (!user) return json({ ok: false, error: "Ta session n'est plus valide. Reconnecte-toi puis réessaie.", code: "SESSION_REQUIRED" }, 401);

    if (body.action === "prepare") {
      const mimeType = String(body.mimeType || "").split(";", 1)[0].trim().toLowerCase();
      const sizeBytes = Number(body.sizeBytes);
      const fileName = safeFileName(body.fileName || "sociality-photo-retouchee");
      if (!IMAGE_MIMES.has(mimeType)) return json({ ok: false, error: "Format photo non accepté. Utilise JPG, PNG ou WebP.", code: "PHOTO_EDIT_MIME_INVALID" }, 415);
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 16 || sizeBytes > MAX_IMAGE_BYTES) {
        return json({ ok: false, error: "La photo retouchée doit peser entre 16 octets et 20 Mo.", code: "PHOTO_EDIT_SIZE_INVALID" }, 413);
      }

      const owned = await db(async (client) => client.query(
        `SELECT m.id::text AS id,m.mime_type,m.media_type
           FROM public.sociality_posts p
           JOIN public.sociality_post_media m ON m.post_id::text=p.id::text
          WHERE p.id::text=$1 AND LOWER(p.author_id::text)=LOWER($2::text)
            AND p.status='published' AND p.deleted_at IS NULL
            AND m.id::text=$3 AND LOWER(m.owner_id::text)=LOWER($2::text)
            AND LOWER(COALESCE(m.media_type,''))='image'
          LIMIT 1`,
        [postId, String(user.id), targetMediaId],
      ));
      if (!owned.rows.length) return json({ ok: false, error: "Cette photo n'existe plus ou ne t'appartient pas.", code: "PHOTO_EDIT_NOT_OWNED" }, 404);

      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const finalKey = `posts/${String(user.id)}/${postId}/${targetMediaId}-retouched-${randomUUID()}-${fileName}`;
      const upload = await createPresignedMediaUpload({ key: finalKey, mimeType, expiresIn: 900 });
      const ticket = createPostMediaUploadTicket({
        ownerId: String(user.id), postId, mediaId: targetMediaId, finalKey,
        fileName, mimeType, sizeBytes, expiresAt,
      });
      return json({ ok: true, action: "prepared", ticket, uploadUrl: upload.url, uploadMethod: upload.method, uploadHeaders: upload.headers, expiresAt });
    }

    if (body.action === "complete") {
      const ticket = verifyPostMediaUploadTicket(String(body.ticket || ""));
      if (!ticket || ticket.ownerId.toLowerCase() !== String(user.id).toLowerCase() || ticket.postId !== postId || ticket.mediaId !== targetMediaId || ticket.mediaType !== "image" || !IMAGE_MIMES.has(ticket.mimeType)) {
        return json({ ok: false, error: "Le ticket de retouche est invalide ou expiré. Recommence l'enregistrement.", code: "PHOTO_EDIT_TICKET_INVALID" }, 403);
      }

      const uploadedMeta = await waitForUploadedMediaObject({ key: ticket.finalKey, sizeBytes: ticket.sizeBytes, mimeType: ticket.mimeType, attempts: 7 });

      let previousKey = null;
      let updated;
      try {
        updated = await db(async (client) => {
          await client.query("BEGIN");
          try {
            const locked = await client.query(
              `SELECT m.id::text AS id,m.storage_provider,m.storage_key
                 FROM public.sociality_posts p
                 JOIN public.sociality_post_media m ON m.post_id::text=p.id::text
                WHERE p.id::text=$1 AND LOWER(p.author_id::text)=LOWER($2::text)
                  AND p.status='published' AND p.deleted_at IS NULL
                  AND m.id::text=$3 AND LOWER(m.owner_id::text)=LOWER($2::text)
                  AND LOWER(COALESCE(m.media_type,''))='image'
                FOR UPDATE OF p,m`,
              [postId, String(user.id), targetMediaId],
            );
            if (!locked.rows.length) throw Object.assign(new Error("Cette photo n'existe plus ou ne t'appartient pas."), { status: 404, code: "PHOTO_EDIT_NOT_OWNED" });
            previousKey = String(locked.rows[0].storage_provider || "").toLowerCase() !== "legacy_bytea" ? locked.rows[0].storage_key : null;
            const result = await client.query(
              `UPDATE public.sociality_post_media
                  SET mime_type=$1,file_name=$2,storage_provider='r2',storage_key=$3,
                      etag=$4,size_bytes=$5,media_data=NULL,processing_status='not_requested',
                      active_video_job_id=NULL,source_metadata='{}'::jsonb
                WHERE id::text=$6 AND post_id::text=$7 AND LOWER(owner_id::text)=LOWER($8::text)
                RETURNING id::text AS id,mime_type,file_name,storage_key,size_bytes,media_type,position`,
              [ticket.mimeType, ticket.fileName, ticket.finalKey, uploadedMeta.etag || null, ticket.sizeBytes, targetMediaId, postId, String(user.id)],
            );
            if (!result.rows.length) throw Object.assign(new Error("La photo retouchée n'a pas pu être associée à la publication."), { status: 409, code: "PHOTO_EDIT_LINK_FAILED" });
            await client.query("COMMIT");
            return result.rows[0];
          } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            throw error;
          }
        });
      } catch (error) {
        await deleteMediaObject(ticket.finalKey).catch(() => {});
        throw error;
      }

      let cleanupPending = false;
      if (previousKey && previousKey !== ticket.finalKey) {
        try { await deleteMediaObject(previousKey); }
        catch (error) {
          cleanupPending = true;
          console.warn("SOCIALITY_PHOTO_EDIT_OLD_OBJECT_CLEANUP_PENDING", { postId, mediaId: targetMediaId, code: error?.code || "STORAGE_DELETE_FAILED" });
        }
      }
      return json({ ok: true, action: "completed", media: updated, cleanupPending, message: cleanupPending ? "Photo modifiée. Le nettoyage de l'ancien fichier est en attente." : "Photo retouchée et enregistrée." });
    }

    return json({ ok: false, error: "Action de retouche inconnue.", code: "PHOTO_EDIT_ACTION_INVALID" }, 400);
  } catch (error) {
    console.error("SOCIALITY_PHOTO_EDIT_FAILED", { code: error?.code || "UNKNOWN" });
    return routeError(error);
  }
}
