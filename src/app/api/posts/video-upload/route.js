import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { hasPremiumVideoAccess } from "../../../../lib/server/sociality-video.js";
import { assertSocialityPublicationSchema } from "../../../../lib/server/sociality-publish-schema.js";
import {
  createMediaUploadTicket,
  createPresignedMediaUpload,
  deleteMediaObject,
  safeFileName,
  waitForUploadedMediaObject,
  verifyMediaUploadTicket,
} from "../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const VISIBILITIES = new Set(["public", "followers", "private"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm"]);

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function normalizeVisibility(value) {
  const raw = String(value || "public").trim().toLowerCase();
  const mapped = ({ "abonnés": "followers", abonnes: "followers", privé: "private", prive: "private" })[raw] || raw;
  return VISIBILITIES.has(mapped) ? mapped : "public";
}

async function selectPost(client, postId, viewerId) {
  const result = await client.query(
    `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,
            p.category,p.hashtags,p.mentions,p.location,
            u.username,u.display_name,u.avatar_url,
            (SELECT COUNT(DISTINCT r.user_id)::int FROM sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
            (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id=p.id) AS comments_count,
            (SELECT r.reaction FROM sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$2 ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
            COALESCE((SELECT json_agg(json_build_object('id',m.id,'url','/api/posts/media/' || m.id,
              'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
              ORDER BY m.position,m.created_at) FROM sociality_post_media m WHERE m.post_id=p.id::text),'[]'::json) AS media_items
       FROM sociality_posts p JOIN sociality_users u ON u.id=p.author_id
      WHERE p.id::text=$1 AND p.status='published'
        AND (p.author_id::text=$2 OR p.visibility='public'
          OR (p.visibility='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
          OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
      LIMIT 1`, [String(postId), String(viewerId || "")],
  );
  return result.rows[0] || null;
}

async function deleteVideoObjectIfUnlinked(ticket, ownerId) {
  try {
    const linked = await db(async (client) => {
      const result = await client.query(
        `SELECT 1 FROM sociality_post_media
          WHERE id=$1 AND post_id=$2 AND owner_id::text=$3 AND storage_key=$4
          LIMIT 1`,
        [ticket.mediaId, ticket.postId, String(ownerId), ticket.finalKey],
      );
      return Boolean(result.rows[0]);
    });
    if (!linked) await deleteMediaObject(ticket.finalKey);
  } catch (error) {
    // A DB/network error must not turn into deletion of a possibly committed video.
    console.warn("SOCIALITY_VIDEO_ORPHAN_CLEANUP_PRESERVED", { code: error?.code || "UNKNOWN" });
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Requête vidéo invalide." }, 400); }

  let user;
  try {
    user = await db((client) => currentUser(request, client));
  } catch (error) {
    console.error("SOCIALITY_VIDEO_UPLOAD_AUTH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "La session SOCIALITY n'a pas pu être vérifiée." }, 503);
  }
  if (!user) return json({ ok: false, error: "Connecte-toi à SOCIALITY pour publier une vidéo." }, 401);

  if (body.action === "prepare" || body.action === "complete") {
    try {
      await db((client) => assertSocialityPublicationSchema(client, { video: true }));
    } catch (schemaError) {
      return json({
        ok: false,
        error: schemaError?.message || "Le schéma Neon de publication vidéo est incomplet. Applique la migration V56.",
        code: schemaError?.code || "SOCIALITY_PUBLICATION_SCHEMA_REQUIRED",
        missingSchema: schemaError?.missingSchema || [],
      }, schemaError?.status || 503);
    }
  }

  if (body.action === "prepare") {
    const sizeBytes = Number(body.sizeBytes);
    const mimeType = String(body.mimeType || "").toLowerCase().split(";")[0].trim();
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 16 || sizeBytes > MAX_VIDEO_BYTES) {
      return json({ ok: false, error: "La vidéo doit peser entre 16 octets et 50 Mo." }, 413);
    }
    if (!VIDEO_MIMES.has(mimeType)) {
      return json({ ok: false, error: "Format vidéo non accepté. Utilise MP4 ou WebM." }, 415);
    }

    const postId = randomUUID();
    const mediaId = randomUUID();
    const fileName = safeFileName(body.fileName || `sociality-video.${mimeType === "video/mp4" ? "mp4" : "webm"}`);
    const finalKey = `posts/${String(user.id)}/${postId}/${mediaId}-${fileName}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    try {
      const upload = await createPresignedMediaUpload({ key: finalKey, mimeType, expiresIn: 900 });
      const ticket = createMediaUploadTicket({
        ownerId: String(user.id), postId, mediaId, finalKey,
        fileName, mimeType, sizeBytes, expiresAt,
      });
      return json({ ok: true, ticket, uploadUrl: upload.url, uploadMethod: upload.method, uploadHeaders: upload.headers, expiresAt });
    } catch (error) {
      console.error("SOCIALITY_VIDEO_UPLOAD_PREPARE_FAILED", { code: error?.code || "UNKNOWN" });
      return json({ ok: false, error: error?.message || "Préparation du téléversement Neon impossible." }, 503);
    }
  }

  let ticket = null;
  try { ticket = verifyMediaUploadTicket(body.ticket); }
  catch (error) {
    console.error("SOCIALITY_VIDEO_UPLOAD_TICKET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Le stockage Neon n'est pas prêt pour finaliser cet envoi." }, 503);
  }
  if (!ticket || ticket.ownerId !== String(user.id)) {
    return json({ ok: false, error: "Ticket de téléversement invalide ou expiré. Prépare à nouveau ta vidéo." }, 403);
  }

  if (body.action === "abort") {
    try {
      const linked = await db(async (client) => {
        const result = await client.query(
          "SELECT 1 FROM sociality_post_media WHERE id=$1 AND storage_key=$2 AND owner_id::text=$3 LIMIT 1",
          [ticket.mediaId, ticket.finalKey, String(user.id)],
        );
        return Boolean(result.rows[0]);
      });
      if (linked) return json({ ok: true, aborted: false, alreadyPublished: true });
      await deleteMediaObject(ticket.finalKey);
      return json({ ok: true, aborted: true });
    } catch (error) {
      console.warn("SOCIALITY_VIDEO_UPLOAD_ABORT_FAILED", { code: error?.code || "UNKNOWN" });
      return json({ ok: false, error: "Le nettoyage du téléversement n'a pas pu être confirmé." }, 503);
    }
  }

  if (body.action !== "complete") return json({ ok: false, error: "Action de téléversement inconnue." }, 400);

  const content = String(body.content || "").trim().slice(0, 5000);
  const category = String(body.category || "Créativité").trim().slice(0, 40) || "Créativité";
  const visibility = normalizeVisibility(body.visibility);
  const enhancementMode = String(body.enhancementMode || "standard").trim().toLowerCase();
  if (!new Set(["none", "standard", "premium"]).has(enhancementMode)) {
    return json({ ok: false, error: "Profil ALGO vidéo invalide." }, 400);
  }
  if (enhancementMode === "premium" && !hasPremiumVideoAccess(user)) {
    return json({ ok: false, error: "ALGO Video Enhancement Pro est réservé aux comptes Premium et aux administrateurs autorisés." }, 403);
  }
  let commitAttempted = false;

  try {
    const uploadedHead = await waitForUploadedMediaObject({
      key: ticket.finalKey,
      sizeBytes: Number(ticket.sizeBytes),
      mimeType: ticket.mimeType,
      attempts: 7,
    });
    if (uploadedHead.size > MAX_VIDEO_BYTES) {
      throw Object.assign(new Error("La vidéo reçue dépasse la limite de 50 Mo."), { code: "VIDEO_UPLOAD_SIZE_MISMATCH", status: 413 });
    }
    const stored = { etag: uploadedHead.etag };

    const post = await db(async (client) => {
      const sessionUser = await currentUser(request, client);
      if (!sessionUser || String(sessionUser.id) !== String(user.id)) {
        throw Object.assign(new Error("La session a expiré avant l'enregistrement de la publication."), { code: "SESSION_EXPIRED" });
      }
      await client.query("BEGIN");
      try {
        let maxAttempts = 3;
        if (enhancementMode !== "none") {
          const configured = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1");
          const engineSettings = configured.rows[0]?.settings || {};
          if (engineSettings.enabled === false) throw Object.assign(new Error("Le traitement vidéo est temporairement désactivé par l’administration."), { code: "VIDEO_ENGINE_DISABLED", status: 503 });
          if (enhancementMode === "premium" && engineSettings.premiumEnabled === false) throw Object.assign(new Error("ALGO Pro est temporairement désactivé par l’administration."), { code: "VIDEO_PRO_DISABLED", status: 503 });
          const configuredAttempts = Number(engineSettings.maxAttempts);
          maxAttempts = Number.isInteger(configuredAttempts) ? Math.max(1, Math.min(10, configuredAttempts)) : 3;
        }
        const existingMedia = await client.query(
          "SELECT post_id FROM sociality_post_media WHERE id=$1 AND storage_key=$2 AND owner_id::text=$3 LIMIT 1",
          [ticket.mediaId, ticket.finalKey, String(user.id)],
        );
        if (existingMedia.rows[0]) {
          const existingPost = await selectPost(client, existingMedia.rows[0].post_id, user.id);
          if (!existingPost) throw Object.assign(new Error("La vidéo existe déjà, mais sa publication ne peut pas être relue."), { code: "POST_READBACK_FAILED" });
          const existingJob = await client.query(
            `SELECT id,status,mode,progress,stage FROM public.sociality_video_jobs
              WHERE media_id=$1 ORDER BY created_at DESC LIMIT 1`, [ticket.mediaId],
          );
          commitAttempted = true;
          await client.query("COMMIT");
          return { post: existingPost, videoJob: existingJob.rows[0] || null };
        }
        await client.query(
          `INSERT INTO sociality_posts (id,author_id,content,post_type,visibility,status,category,hashtags,mentions,location)
           VALUES ($1,$2,$3,'post',$4,'published',$5,'[]'::jsonb,'[]'::jsonb,NULL)`,
          [ticket.postId, user.id, content, visibility, category],
        );
        await client.query(
          `INSERT INTO sociality_post_media (id,post_id,owner_id,media_type,mime_type,file_name,storage_provider,storage_key,etag,size_bytes,position)
           VALUES ($1,$2,$3,'video',$4,$5,'r2',$6,$7,$8,0)`,
          [ticket.mediaId, ticket.postId, String(user.id), ticket.mimeType, ticket.fileName, ticket.finalKey, stored.etag, Number(ticket.sizeBytes)],
        );
        let videoJob = null;
        if (enhancementMode !== "none") {
          const jobId = randomUUID();
          const jobResult = await client.query(
            `INSERT INTO sociality_video_jobs(id,media_id,post_id,owner_id,requested_by,mode,status,stage,max_attempts)
             VALUES($1,$2,$3,$4,$4,$5,'queued','queued',$6)
             RETURNING id,status,mode,progress,stage`,
            [jobId, ticket.mediaId, ticket.postId, String(user.id), enhancementMode === "premium" ? "premium" : "standard", maxAttempts],
          );
          videoJob = jobResult.rows[0] || null;
          await client.query(
            `UPDATE sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1`,
            [ticket.mediaId, jobId],
          );
        }
        const savedPost = await selectPost(client, ticket.postId, user.id);
        if (!savedPost || !Array.isArray(savedPost.media_items) || !savedPost.media_items.length) {
          throw Object.assign(new Error("SOCIALITY n'a pas pu relire la publication vidéo après son enregistrement."), { code: "POST_READBACK_FAILED" });
        }
        commitAttempted = true;
        await client.query("COMMIT");
        return { post: savedPost, videoJob };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });

    return json({ ok: true, post: post.post, videoJob: post.videoJob, processingQueued: Boolean(post.videoJob) }, 201);
  } catch (error) {
    // A dropped response while COMMIT is in flight is ambiguous: PostgreSQL may
    // already have committed. Keep the object in that case to avoid dangling rows.
    if (!commitAttempted) await deleteVideoObjectIfUnlinked(ticket, user.id);
    const code = error?.code || "VIDEO_PUBLISH_FAILED";
    console.error("SOCIALITY_VIDEO_PUBLISH_FAILED", { code });
    return json({ ok: false, error: error?.message || "La vidéo n'a pas été publiée. Aucune réussite ne sera annoncée.", code }, error?.status || 503);
  }
}
