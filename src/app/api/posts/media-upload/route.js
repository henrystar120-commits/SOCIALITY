import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { assertSocialityPublicationSchema } from "../../../../lib/server/sociality-publish-schema.js";
import {
  createPostMediaUploadTicket,
  createPresignedMediaUpload,
  deleteMediaObject,
  safeFileName,
  waitForUploadedMediaObject,
  verifyPostMediaUploadTicket,
} from "../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILES = 6;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = 80 * 1024 * 1024;
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm"]);
const VISIBILITIES = new Set(["public", "followers", "close_friends", "private"]);

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function normalizeVisibility(value) {
  const raw = String(value || "public").trim().toLowerCase();
  const mapped = ({ "abonnés": "followers", abonnes: "followers", "amis proches": "close_friends", privé: "private", prive: "private" })[raw] || raw;
  return VISIBILITIES.has(mapped) ? mapped : "public";
}

function cleanList(value, prefix, limit = 20) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[\s,;]+/);
  return [...new Set(source.map((item) => String(item || "").trim().replace(new RegExp(`^${prefix}`), "").toLowerCase())
    .filter((item) => /^[\p{L}\p{N}_.-]{1,40}$/u.test(item)))].slice(0, limit);
}

function validateFileManifest(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_FILES) {
    throw Object.assign(new Error("Ajoute entre 1 et 6 médias à ta publication."), { status: 400, code: "POST_MEDIA_COUNT_INVALID" });
  }
  let total = 0;
  return files.map((raw, index) => {
    const mimeType = String(raw?.mimeType || raw?.type || "").split(";", 1)[0].trim().toLowerCase();
    const sizeBytes = Number(raw?.sizeBytes);
    const mediaType = IMAGE_MIMES.has(mimeType) ? "image" : VIDEO_MIMES.has(mimeType) ? "video" : "";
    const maximum = mediaType === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (!mediaType) throw Object.assign(new Error(`Format non accepté pour le média ${index + 1}. Utilise JPG, PNG, WebP, MP4 ou WebM.`), { status: 415, code: "POST_MEDIA_TYPE_INVALID" });
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 16 || sizeBytes > maximum) {
      throw Object.assign(new Error(mediaType === "image" ? `L'image ${index + 1} doit peser entre 16 octets et 20 Mo.` : `La vidéo ${index + 1} doit peser entre 16 octets et 50 Mo.`), { status: 413, code: "POST_MEDIA_SIZE_INVALID" });
    }
    total += sizeBytes;
    if (total > MAX_TOTAL_BYTES) throw Object.assign(new Error("La taille totale des médias dépasse 80 Mo."), { status: 413, code: "POST_MEDIA_TOTAL_TOO_LARGE" });
    return {
      index,
      fileName: safeFileName(raw?.fileName || raw?.name || `sociality-${mediaType}-${index + 1}`),
      mimeType,
      mediaType,
      sizeBytes,
    };
  });
}

function readTickets(value, ownerId) {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_FILES) {
    throw Object.assign(new Error("Liste de médias invalide."), { status: 400, code: "POST_MEDIA_TICKETS_INVALID" });
  }
  const tickets = value.map((raw) => {
    const ticket = verifyPostMediaUploadTicket(String(raw || ""));
    if (!ticket || ticket.ownerId !== String(ownerId)) {
      throw Object.assign(new Error("Un ticket média est invalide ou expiré. Recommence l'envoi."), { status: 403, code: "POST_MEDIA_TICKET_INVALID" });
    }
    return ticket;
  });
  const postId = tickets[0].postId;
  if (tickets.some((ticket) => ticket.postId !== postId) || new Set(tickets.map((ticket) => ticket.mediaId)).size !== tickets.length) {
    throw Object.assign(new Error("Les tickets ne correspondent pas à une même publication."), { status: 400, code: "POST_MEDIA_TICKET_MISMATCH" });
  }
  const total = tickets.reduce((sum, ticket) => sum + ticket.sizeBytes, 0);
  if (total > MAX_TOTAL_BYTES) throw Object.assign(new Error("La taille totale des médias dépasse 80 Mo."), { status: 413, code: "POST_MEDIA_TOTAL_TOO_LARGE" });
  return tickets;
}

async function selectPost(client, postId, viewerId) {
  const result = await client.query(
    `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,
            p.category,p.hashtags,p.mentions,p.location,
            COALESCE((to_jsonb(p)->>'download_allowed')::boolean,FALSE) AS download_allowed,
            COALESCE((to_jsonb(p)->>'premium_no_watermark_allowed')::boolean,FALSE) AS premium_no_watermark_allowed,
            u.username,u.display_name,u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
            COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
              FROM sociality_user_identity_badges b WHERE b.user_id=u.id
                AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
            (SELECT COUNT(DISTINCT r.user_id)::int FROM sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
            (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id=p.id) AS comments_count,
            (SELECT r.reaction FROM sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$2 ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
            COALESCE((SELECT json_agg(json_build_object('id',m.id,
              'url',CASE WHEN latest_job.manifest_key IS NOT NULL THEN '/api/video/stream/' || m.id || '?file=compatibility%2Fplayback.mp4' ELSE '/api/posts/media/' || m.id END,
              'original_url','/api/posts/media/' || m.id,
              'compatible_url',CASE WHEN latest_job.manifest_key IS NOT NULL THEN '/api/video/stream/' || m.id || '?file=compatibility%2Fplayback.mp4' ELSE NULL END,
              'processing_status',COALESCE(m.processing_status,'not_requested'),
              'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
              ORDER BY m.position,m.created_at)
              FROM sociality_post_media m
              LEFT JOIN LATERAL (SELECT vj.manifest_key FROM public.sociality_video_jobs vj
                WHERE vj.media_id=m.id AND vj.status='completed' AND vj.manifest_key IS NOT NULL
                ORDER BY vj.created_at DESC LIMIT 1) latest_job ON TRUE
              WHERE m.post_id=p.id::text),'[]'::json) AS media_items
       FROM sociality_posts p JOIN sociality_users u ON u.id=p.author_id
      WHERE p.id::text=$1 AND p.status='published'
        AND (p.author_id::text=$2 OR p.visibility='public'
          OR (p.visibility='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
          OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
      LIMIT 1`, [String(postId), String(viewerId || "")],
  );
  return result.rows[0] || null;
}

async function handlePrepare(user, body) {
  const manifest = validateFileManifest(body.files);
  let postId = randomUUID();
  if (body.postId) {
    const requestedPostId = String(body.postId);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedPostId)) {
      throw Object.assign(new Error("Identifiant de publication invalide."), { status: 400, code: "POST_ID_INVALID" });
    }
    const owned = await db(async (client) => client.query(
      "SELECT id FROM sociality_posts WHERE id::text=$1 AND author_id::text=$2 AND status='published' LIMIT 1",
      [requestedPostId, String(user.id)],
    ));
    if (!owned.rows.length) throw Object.assign(new Error("Cette publication n'existe plus ou ne t'appartient pas."), { status: 404, code: "POST_NOT_OWNED" });
    postId = requestedPostId;
  }
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const items = [];
  for (const file of manifest) {
    const mediaId = randomUUID();
    const finalKey = `posts/${String(user.id)}/${postId}/${mediaId}-${file.fileName}`;
    const upload = await createPresignedMediaUpload({ key: finalKey, mimeType: file.mimeType, expiresIn: 900 });
    const ticket = createPostMediaUploadTicket({
      ownerId: String(user.id), postId, mediaId, finalKey,
      fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, expiresAt,
    });
    items.push({
      mediaId,
      ticket,
      uploadUrl: upload.url,
      uploadMethod: upload.method,
      uploadHeaders: upload.headers,
      fileName: file.fileName,
      mimeType: file.mimeType,
      mediaType: file.mediaType,
      sizeBytes: file.sizeBytes,
      position: file.index,
    });
  }
  return json({ ok: true, postId, items, expiresAt });
}

async function handleAbort(user, body) {
  const tickets = readTickets(body.tickets, user.id);
  const linked = await db(async (client) => {
    const result = await client.query(
      `SELECT id FROM sociality_post_media
        WHERE id=ANY($1::text[]) AND post_id=$2 AND owner_id::text=$3`,
      [tickets.map((ticket) => ticket.mediaId), tickets[0].postId, String(user.id)],
    );
    return new Set(result.rows.map((row) => String(row.id)));
  });
  let removed = 0;
  for (const ticket of tickets) {
    if (linked.has(ticket.mediaId)) continue;
    await deleteMediaObject(ticket.finalKey).catch(() => {});
    removed += 1;
  }
  return json({ ok: true, aborted: removed, alreadyPublished: linked.size === tickets.length });
}

async function cleanupUnlinkedPostMedia(tickets, ownerId) {
  if (!Array.isArray(tickets) || !tickets.length) return { deleted: 0, preserved: 0 };
  let linkedIds;
  try {
    linkedIds = await db(async (client) => {
      const result = await client.query(
        `SELECT id FROM sociality_post_media
          WHERE id=ANY($1::text[]) AND post_id=$2 AND owner_id::text=$3
            AND storage_key=ANY($4::text[])`,
        [tickets.map((ticket) => ticket.mediaId), tickets[0].postId, String(ownerId), tickets.map((ticket) => ticket.finalKey)],
      );
      return new Set(result.rows.map((row) => String(row.id)));
    });
  } catch (error) {
    // If PostgreSQL is unavailable, preserving the object is safer than
    // deleting bytes that may already be referenced by a committed row.
    console.warn("SOCIALITY_POST_MEDIA_CLEANUP_DB_UNAVAILABLE", { code: error?.code || "UNKNOWN" });
    return { deleted: 0, preserved: tickets.length };
  }

  let deleted = 0;
  let preserved = 0;
  for (const ticket of tickets) {
    if (linkedIds.has(ticket.mediaId)) {
      preserved += 1;
      continue;
    }
    try {
      await deleteMediaObject(ticket.finalKey);
      deleted += 1;
    } catch (error) {
      preserved += 1;
      console.warn("SOCIALITY_POST_MEDIA_ORPHAN_CLEANUP_FAILED", { code: error?.code || "UNKNOWN" });
    }
  }
  return { deleted, preserved };
}

async function handleComplete(request, user, body) {
  const tickets = readTickets(body.tickets, user.id);
  if (body.postId && String(body.postId) !== tickets[0].postId) {
    throw Object.assign(new Error("La publication et les tickets média ne correspondent pas."), { status: 400, code: "POST_MEDIA_POST_ID_MISMATCH" });
  }
  const content = String(body.content || "").trim();
  if (content.length > 5000) return json({ ok: false, error: "La description ne peut pas dépasser 5 000 caractères." }, 400);
  const category = String(body.category || "Tout").trim().slice(0, 40) || "Tout";
  const visibility = normalizeVisibility(body.visibility);
  const hashtags = cleanList(body.hashtags, "#");
  const mentions = cleanList(body.mentions, "@");
  const location = String(body.location || "").trim().slice(0, 120) || null;
  if (!content && !tickets.length) return json({ ok: false, error: "Ajoute un texte ou un média avant de publier." }, 400);

  // Confirm the full object exists in Neon and matches the signed manifest before
  // inserting any public post metadata. The bytes never enter the Vercel function.
  for (const ticket of tickets) {
    try {
      await waitForUploadedMediaObject({
        key: ticket.finalKey,
        sizeBytes: ticket.sizeBytes,
        mimeType: ticket.mimeType,
        attempts: 7,
      });
    } catch (error) {
      const code = error?.code || "POST_MEDIA_UPLOAD_INCOMPLETE";
      const message = code === "MEDIA_STORAGE_SIGNATURE_MISMATCH"
        ? `Le contenu de « ${ticket.fileName} » n'est pas un fichier ${ticket.mediaType} valide.`
        : error?.message || `Le transfert de « ${ticket.fileName} » n'est pas encore confirmé dans Neon.`;
      throw Object.assign(new Error(message), {
        status: error?.status || 502,
        code: code === "MEDIA_STORAGE_SIGNATURE_MISMATCH" ? "POST_MEDIA_SIGNATURE_INVALID" : code,
      });
    }
  }

  let commitIssued = false;
  let oldStorageKeys = [];
  try {
    const post = await db(async (client) => {
      const sessionUser = await currentUser(request, client);
      if (!sessionUser || String(sessionUser.id) !== String(user.id)) {
        throw Object.assign(new Error("Ta session a expiré avant l'enregistrement. Reconnecte-toi puis réessaie."), { status: 401, code: "SESSION_EXPIRED" });
      }

      // Idempotency: if the browser retries after a lost response, return the
      // already-committed post instead of creating a duplicate.
      const existing = await client.query(
        `SELECT id FROM sociality_post_media
          WHERE id=ANY($1::text[]) AND post_id=$2 AND owner_id::text=$3`,
        [tickets.map((ticket) => ticket.mediaId), tickets[0].postId, String(user.id)],
      );
      if (existing.rows.length === tickets.length) {
        const existingPost = await selectPost(client, tickets[0].postId, user.id);
        if (existingPost) return existingPost;
      }
      if (existing.rows.length) {
        throw Object.assign(new Error("La publication existe partiellement. Les médias ont été conservés pour éviter toute perte ; contacte le support avec le code POST_MEDIA_PARTIAL_COMMIT."), { code: "POST_MEDIA_PARTIAL_COMMIT" });
      }

      const postOwner = await client.query(
        "SELECT id FROM sociality_posts WHERE id::text=$1 AND author_id::text=$2 AND status='published' LIMIT 1",
        [tickets[0].postId, String(user.id)],
      );
      const isEditing = postOwner.rows.length > 0;
      if (body.replaceMedia === true && !isEditing && body.postId) {
        throw Object.assign(new Error("La publication à modifier n'est plus disponible."), { status: 404, code: "POST_NOT_OWNED" });
      }

      await client.query("BEGIN");
      try {
        if (isEditing) {
          await client.query(
            `UPDATE sociality_posts
                SET content=$1, visibility=$2, category=$3, hashtags=$4::jsonb, mentions=$5::jsonb, location=$6
              WHERE id::text=$7 AND author_id::text=$8`,
            [content, visibility, category, JSON.stringify(hashtags), JSON.stringify(mentions), location, tickets[0].postId, String(user.id)],
          );
          if (body.replaceMedia === true) {
            const oldRows = await client.query(
              "SELECT storage_provider,storage_key FROM sociality_post_media WHERE post_id::text=$1 AND owner_id::text=$2",
              [tickets[0].postId, String(user.id)],
            );
            oldStorageKeys = oldRows.rows.filter((row) => row.storage_provider === "r2" && row.storage_key).map((row) => row.storage_key);
            await client.query(
              "DELETE FROM sociality_post_media WHERE post_id::text=$1 AND owner_id::text=$2",
              [tickets[0].postId, String(user.id)],
            );
          }
        } else {
          await client.query(
            `INSERT INTO sociality_posts (id,author_id,content,post_type,visibility,status,category,hashtags,mentions,location)
             VALUES ($1,$2,$3,'post',$4,'published',$5,$6::jsonb,$7::jsonb,$8)`,
            [tickets[0].postId, user.id, content, visibility, category, JSON.stringify(hashtags), JSON.stringify(mentions), location],
          );
        }
        for (const ticket of tickets) {
          await client.query(
            `INSERT INTO sociality_post_media (id,post_id,owner_id,media_type,mime_type,file_name,storage_provider,storage_key,etag,size_bytes,position)
             VALUES ($1,$2,$3,$4,$5,$6,'r2',$7,$8,$9,$10)`,
            [ticket.mediaId, ticket.postId, String(user.id), ticket.mediaType, ticket.mimeType, ticket.fileName, ticket.finalKey, null, ticket.sizeBytes, tickets.indexOf(ticket)],
          );
          // Queue an adaptive HD derivative (up to 1080p when the source allows it). The original object remains untouched.
          if (ticket.mediaType === "video") {
            const jobId = randomUUID();
            const settings = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1");
            const configuredAttempts = Number(settings.rows[0]?.settings?.maxAttempts);
            const maxAttempts = Number.isInteger(configuredAttempts) ? Math.max(1, Math.min(10, configuredAttempts)) : 3;
            await client.query(
              `INSERT INTO public.sociality_video_jobs(id,media_id,post_id,owner_id,requested_by,mode,status,stage,max_attempts)
               VALUES($1,$2,$3,$4,$4,'standard','queued','queued',$5)`,
              [jobId, ticket.mediaId, ticket.postId, String(user.id), maxAttempts],
            );
            await client.query("UPDATE public.sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1", [ticket.mediaId, jobId]);
          }
        }
        const savedPost = await selectPost(client, tickets[0].postId, user.id);
        if (!savedPost || !Array.isArray(savedPost.media_items) || savedPost.media_items.length !== tickets.length) {
          throw Object.assign(new Error("SOCIALITY n'a pas pu confirmer tous les médias après leur enregistrement."), { code: "POST_READBACK_FAILED" });
        }
        commitIssued = true;
        await client.query("COMMIT");
        return savedPost;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
    if (oldStorageKeys.length) await Promise.all(oldStorageKeys.map((key) => deleteMediaObject(key).catch(() => {})));
    return json({ ok: true, post }, 201);
  } catch (error) {
    // Do not delete objects after COMMIT was issued: the server may have
    // committed even if the response was interrupted.
    if (!commitIssued && error?.code !== "POST_MEDIA_PARTIAL_COMMIT") {
      await cleanupUnlinkedPostMedia(tickets, user.id);
    }
    throw error;
  }
}


export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Requête de téléversement invalide." }, 400); }

  try {
    // Release the auth query's pooled client before any handler opens its own
    // short database operation. The SOCIALITY pool is intentionally max=1.
    const user = await db((client) => currentUser(request, client));
    if (!user) return json({ ok: false, error: "Connecte-toi à SOCIALITY pour publier." }, 401);
    if (body.action === "prepare" || body.action === "complete") {
      try {
        await db((client) => assertSocialityPublicationSchema(client));
      } catch (schemaError) {
        return json({
          ok: false,
          error: schemaError?.message || "Le schéma Neon de publication photo est incomplet. Applique la migration V56.",
          code: schemaError?.code || "SOCIALITY_PUBLICATION_SCHEMA_REQUIRED",
          missingSchema: schemaError?.missingSchema || [],
        }, schemaError?.status || 503);
      }
    }
    if (body.action === "prepare") return await handlePrepare(user, body);
    if (body.action === "complete") return await handleComplete(request, user, body);
    if (body.action === "abort") return await handleAbort(user, body);
    return json({ ok: false, error: "Action de téléversement inconnue." }, 400);
  } catch (error) {
    const code = error?.code || "POST_MEDIA_UPLOAD_FAILED";
    console.error("SOCIALITY_POST_MEDIA_UPLOAD_FAILED", {
      action: String(body?.action || "unknown"),
      code,
      message: String(error?.message || "").slice(0, 240),
      table: error?.table || null,
      column: error?.column || null,
      constraint: error?.constraint || null,
    });
    return json({
      ok: false,
      error: error?.message || "Les médias n'ont pas pu être enregistrés. Aucun post n'a été confirmé.",
      code,
    }, error?.status || 503);
  }
}
