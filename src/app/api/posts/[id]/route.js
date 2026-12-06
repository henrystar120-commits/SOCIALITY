import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { putMediaObject, safeFileName, deleteMediaObject, deleteProcessedVideoObjects } from "../../../../lib/server/sociality-media.js";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function cleanupOnlyUnreferencedUploadedKeys(keys) {
  const uniqueKeys = [...new Set((keys || []).filter((key) => typeof key === "string" && key))];
  if (!uniqueKeys.length) return;
  try {
    const referenced = await db((client) => client.query(
      `SELECT storage_key FROM public.sociality_post_media WHERE storage_key=ANY($1::text[])`,
      [uniqueKeys],
    ));
    const inUse = new Set(referenced.rows.map((row) => String(row.storage_key)));
    await Promise.allSettled(uniqueKeys.filter((key) => !inUse.has(key)).map((key) => deleteMediaObject(key)));
  } catch (error) {
    console.warn("SOCIALITY_MEDIA_CLEANUP_DEFERRED", { code: error?.code || "DATABASE_UNAVAILABLE", count: uniqueKeys.length });
  }
}

const MAX_FILES = 6;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = 80 * 1024 * 1024;
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}
function cleanList(value, prefix) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[\s,;]+/);
  return [...new Set(source.map((item) => String(item || "").trim().replace(new RegExp(`^${prefix}`), "").toLowerCase()).filter((item) => /^[\p{L}\p{N}_.-]{1,40}$/u.test(item)))].slice(0, 20);
}
function visibility(value) {
  const raw = String(value || "public").trim().toLowerCase();
  const mapped = ({ "abonnés": "followers", abonnes: "followers", "amis proches": "close_friends", privé: "private", prive: "private" })[raw] || raw;
  return ["public", "followers", "close_friends", "private"].includes(mapped) ? mapped : "public";
}
function detect(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: "image", mime: "image/jpeg" };
  if (bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => bytes[i] === v)) return { type: "image", mime: "image/png" };
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0,4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8,12)).toString("ascii") === "WEBP") return { type: "image", mime: "image/webp" };
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(4,8)).toString("ascii") === "ftyp") return { type: "video", mime: "video/mp4" };
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { type: "video", mime: "video/webm" };
  return null;
}
async function parse(request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    return { content: String(form.get("content") || "").trim(), visibility: visibility(form.get("visibility")),
      category: String(form.get("category") || "Tout").trim().slice(0,40) || "Tout", hashtags: cleanList(form.get("hashtags"), "#"),
      mentions: cleanList(form.get("mentions"), "@"), location: String(form.get("location") || "").trim().slice(0,120),
      replaceMedia: String(form.get("replaceMedia") || "false") === "true",
      files: form.getAll("media").filter((f) => f && typeof f.arrayBuffer === "function" && Number(f.size) > 0) };
  }
  const body = await request.json();
  return { content: String(body?.content || "").trim(), visibility: visibility(body?.visibility), category: String(body?.category || "Tout").trim().slice(0,40) || "Tout",
    hashtags: cleanList(body?.hashtags ?? body?.tags, "#"), mentions: cleanList(body?.mentions, "@"), location: String(body?.location || "").trim().slice(0,120),
    replaceMedia: body?.replaceMedia === true, files: [] };
}
async function selectPost(client, id, ownerId) {
  const result = await client.query(
    `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,p.category,p.hashtags,p.mentions,p.location,
            u.username,u.display_name,u.avatar_url,
            COALESCE((SELECT json_agg(json_build_object('id',m.id,'url','/api/posts/media/' || m.id,'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes) ORDER BY m.position,m.created_at)
              FROM sociality_post_media m WHERE m.post_id=p.id::text),'[]'::json) AS media_items
       FROM sociality_posts p JOIN sociality_users u ON u.id=p.author_id
      WHERE p.id::text=$1 AND p.author_id::text=$2 AND p.status='published' AND p.deleted_at IS NULL LIMIT 1`, [String(id), String(ownerId)],
  );
  return result.rows[0] || null;
}

export async function PATCH(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  let payload;
  try { payload = await parse(request); } catch { return json({ ok: false, error: "Données de publication invalides." }, 400); }
  if (payload.content.length > 5000) return json({ ok: false, error: "La description ne peut pas dépasser 5 000 caractères." }, 400);
  if (payload.files.length > MAX_FILES) return json({ ok: false, error: "Six médias maximum par publication." }, 413);
  const checked = [];
  let total = 0;
  for (const file of payload.files) {
    total += Number(file.size || 0);
    if (file.size < 16 || total > MAX_TOTAL_BYTES) return json({ ok: false, error: "La taille totale des médias dépasse 80 Mo." }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detect(bytes);
    if (bytes.length !== file.size || !type) return json({ ok: false, error: "Format média invalide. Utilise JPG, PNG, WebP, MP4 ou WebM." }, 415);
    if (bytes.length > (type.type === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) return json({ ok: false, error: "Un média dépasse la taille maximale autorisée." }, 413);
    checked.push({ file, bytes, ...type });
  }
  const uploadedKeys = [];
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const existing = await selectPost(client, id, user.id);
      if (!existing) return json({ ok: false, error: "Publication introuvable ou modification non autorisée." }, 404);
      const uploaded = [];
      for (let index=0; index<checked.length; index+=1) {
        const item = checked[index]; const mediaId = randomUUID();
        const key = `posts/${String(user.id)}/${String(id)}/${mediaId}-${safeFileName(item.file.name)}`;
        const stored = await putMediaObject({ key, bytes: item.bytes, mimeType: item.mime, metadata: { ownerId: user.id, postId: id, mediaId, kind: "post" } });
        uploadedKeys.push(key); uploaded.push({ id: mediaId, key, stored, item, position: index });
      }
      await client.query("BEGIN");
      let oldKeys = [];
      try {
        const updated = await client.query(
          `UPDATE sociality_posts SET content=$1,visibility=$2,category=$3,hashtags=$4::jsonb,mentions=$5::jsonb,location=$6
            WHERE id::text=$7 AND author_id::text=$8 AND status='published' AND deleted_at IS NULL RETURNING id`,
          [payload.content, payload.visibility, payload.category, JSON.stringify(payload.hashtags), JSON.stringify(payload.mentions), payload.location || null, String(id), String(user.id)],
        );
        if (!updated.rows.length) {
          await client.query("ROLLBACK");
          for (const key of uploadedKeys) await deleteMediaObject(key).catch(() => {});
          uploadedKeys.length = 0;
          return json({ ok: false, error: "Publication introuvable ou modification non autorisée." }, 404);
        }
        if (payload.replaceMedia || checked.length) {
          const old = await client.query("SELECT storage_provider,storage_key FROM sociality_post_media WHERE post_id=$1 FOR UPDATE", [String(id)]);
          oldKeys = old.rows.filter((row) => row.storage_provider === "r2" && row.storage_key).map((row) => row.storage_key);
          await client.query("DELETE FROM sociality_post_media WHERE post_id=$1", [String(id)]);
          for (const entry of uploaded) {
            await client.query(
              `INSERT INTO sociality_post_media (id,post_id,owner_id,media_type,mime_type,file_name,storage_provider,storage_key,etag,size_bytes,position)
               VALUES ($1,$2,$3,$4,$5,$6,'r2',$7,$8,$9,$10)`,
              [entry.id, String(id), String(user.id), entry.item.type, entry.item.mime, safeFileName(entry.item.file.name), entry.key, entry.stored.etag, entry.item.bytes.byteLength, entry.position],
            );
          }
        }
        const updatedPost = await selectPost(client, id, user.id);
        if (!updatedPost) throw Object.assign(new Error("La publication modifiée n'a pas pu être relue."), { code: "POST_READBACK_FAILED" });
        await client.query("COMMIT");
        uploadedKeys.length = 0;
        for (const key of oldKeys) await deleteMediaObject(key).catch(() => {});
        return json({ ok: true, post: updatedPost });
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    await cleanupOnlyUnreferencedUploadedKeys(uploadedKeys);
    const code = error?.code || "UNKNOWN";
    console.error("SOCIALITY_POST_UPDATE_FAILED", { code });
    return json({ ok: false, error: code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Modification de la publication non confirmée par le serveur.", code }, 503);
  }
}

export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée.", code: "ORIGIN_FORBIDDEN" }, 403);
  const { id } = await context.params;
  const postId = String(id || "").trim();
  if (!postId || postId.length > 160) return json({ ok: false, error: "Identifiant de publication invalide.", code: "POST_ID_INVALID" }, 400);

  try {
    // Phase 1: atomically hide the post and snapshot every original/derived object
    // key. We deliberately keep the media rows until storage cleanup succeeds so
    // a retry can resume after an Object Storage outage.
    const snapshot = await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return { response: json({ ok: false, error: "Ta session n'est plus valide. Reconnecte-toi puis réessaie.", code: "SESSION_REQUIRED" }, 401) };

      await client.query("BEGIN");
      try {
        const existing = await client.query(
          `SELECT p.id::text AS id,p.author_id::text AS author_id,p.deleted_at,
                  (LOWER(p.author_id::text)=LOWER($2::text)) AS is_owner
             FROM public.sociality_posts p
            WHERE p.id::text=$1
            FOR UPDATE`,
          [postId, String(user.id)],
        );
        const post = existing.rows[0];
        if (!post) {
          // Idempotent delete: a duplicate click or an already-cleaned stale card
          // is a successful no-op after the caller has authenticated.
          await client.query("ROLLBACK");
          return { response: json({ ok: true, deleted: true, alreadyAbsent: true, cleanupPending: false, id: postId, message: "La publication était déjà absente du serveur." }, 200) };
        }
        if (post.is_owner !== true) {
          await client.query("ROLLBACK");
          return { response: json({ ok: false, error: "Tu ne peux supprimer que tes propres publications.", code: "POST_DELETE_FORBIDDEN" }, 403) };
        }

        const mediaResult = await client.query(
          `SELECT id::text AS id,owner_id::text AS owner_id,media_type,
                  storage_provider,storage_key
             FROM public.sociality_post_media
            WHERE post_id::text=$1
            ORDER BY position,created_at,id
            FOR UPDATE`,
          [postId],
        );
        const media = mediaResult.rows;
        const mediaIds = media.map((row) => String(row.id));
        const hasVideoJobs = await client.query("SELECT to_regclass('public.sociality_video_jobs') IS NOT NULL AS present");
        const hasVideoVariants = await client.query("SELECT to_regclass('public.sociality_video_variants') IS NOT NULL AS present");
        const hasExportJobs = await client.query("SELECT to_regclass('public.sociality_media_export_jobs') IS NOT NULL AS present");
        let jobs = [];
        let variants = [];
        let exports = [];

        if (hasVideoJobs.rows[0]?.present) {
          const result = await client.query(
            `SELECT id::text AS id,media_id::text AS media_id,owner_id::text AS owner_id,manifest_key
               FROM public.sociality_video_jobs
              WHERE post_id::text=$1
              FOR UPDATE`,
            [postId],
          );
          jobs = result.rows;
        }
        if (hasVideoVariants.rows[0]?.present && mediaIds.length) {
          const result = await client.query(
            `SELECT object_key FROM public.sociality_video_variants
              WHERE media_id::text=ANY($1::text[])
              FOR UPDATE`,
            [mediaIds],
          );
          variants = result.rows;
        }
        if (hasExportJobs.rows[0]?.present) {
          const result = await client.query(
            `SELECT object_key FROM public.sociality_media_export_jobs
              WHERE post_id::text=$1
              FOR UPDATE`,
            [postId],
          );
          exports = result.rows;
        }

        const marked = await client.query(
          `UPDATE public.sociality_posts
              SET deleted_at=COALESCE(deleted_at,NOW())
            WHERE id::text=$1 AND LOWER(author_id::text)=LOWER($2::text)
            RETURNING id::text AS id,deleted_at`,
          [postId, String(user.id)],
        );
        if (!marked.rows.length) {
          await client.query("ROLLBACK");
          return { response: json({ ok: false, error: "Le serveur n'a pas confirmé la suppression de cette publication.", code: "POST_DELETE_NOT_CONFIRMED" }, 409) };
        }

        if (hasVideoJobs.rows[0]?.present) {
          await client.query(
            `UPDATE public.sociality_video_jobs
                SET cancel_requested=TRUE,updated_at=NOW(),error_code='POST_DELETED',
                    error_message='La publication a été supprimée ; le traitement vidéo est annulé.'
              WHERE post_id::text=$1 AND status IN ('queued','processing')`,
            [postId],
          );
        }
        await client.query("COMMIT");
        return { post: marked.rows[0], userId: String(user.id), media, jobs, variants, exports };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
    if (snapshot?.response) return snapshot.response;

    const allKeys = new Set();
    for (const row of snapshot.media || []) {
      const provider = String(row.storage_provider || "legacy_bytea").toLowerCase();
      if (provider !== "legacy_bytea" && row.storage_key) allKeys.add(String(row.storage_key));
    }
    for (const row of snapshot.jobs || []) if (row.manifest_key) allKeys.add(String(row.manifest_key));
    for (const row of snapshot.variants || []) if (row.object_key) allKeys.add(String(row.object_key));
    for (const row of snapshot.exports || []) if (row.object_key) allKeys.add(String(row.object_key));

    const cleanupFailures = [];
    const storageResults = await Promise.allSettled([...allKeys].map((key) => deleteMediaObject(key)));
    storageResults.forEach((result, index) => {
      if (result.status === "rejected") cleanupFailures.push({ kind: "object", code: result.reason?.code || "STORAGE_DELETE_FAILED", keyCount: 1 });
    });

    // Sweep all derivatives for each exact processing-job prefix. This catches
    // segmented HLS files even when a variant row was never committed.
    const prefixes = new Set();
    for (const job of snapshot.jobs || []) {
      const parts = [job.owner_id, postId, job.media_id, job.id].map((part) => String(part || ""));
      if (parts.every((part) => /^[a-zA-Z0-9_-]{1,160}$/.test(part))) {
        prefixes.add(`processed/${parts[0]}/${parts[1]}/${parts[2]}/${parts[3]}/`);
      }
    }
    const prefixResults = await Promise.allSettled([...prefixes].map((prefix) => deleteProcessedVideoObjects(prefix)));
    prefixResults.forEach((result) => {
      if (result.status === "rejected") cleanupFailures.push({ kind: "video_derivatives", code: result.reason?.code || "VIDEO_DERIVATIVE_DELETE_FAILED" });
    });

    if (cleanupFailures.length) {
      console.warn("SOCIALITY_POST_DELETE_STORAGE_CLEANUP_PENDING", {
        postId, failures: cleanupFailures.map(({ kind, code }) => ({ kind, code })),
      });
      return json({
        ok: true,
        deleted: true,
        cleanupPending: true,
        id: postId,
        deletedAt: snapshot.post.deleted_at,
        message: "La publication est retirée du réseau. Le stockage a signalé un nettoyage incomplet ; tu peux relancer la suppression après le rétablissement du service.",
      }, 202);
    }

    // Phase 2: every storage object is now gone (or was already absent), so its
    // database media rows and dependent jobs can safely be removed. The post row
    // remains as a tombstone to prevent stale feed cursors from resurrecting it.
    await db(async (client) => {
      await client.query("BEGIN");
      try {
        const owned = await client.query(
          `SELECT id FROM public.sociality_posts
            WHERE id::text=$1 AND LOWER(author_id::text)=LOWER($2::text) AND deleted_at IS NOT NULL
            FOR UPDATE`,
          [postId, snapshot.userId],
        );
        if (!owned.rows.length) throw Object.assign(new Error("La publication a changé pendant le nettoyage."), { code: "POST_DELETE_STATE_CHANGED" });

        const optionalDeletes = [
          ["sociality_comments", `DELETE FROM public.sociality_comments WHERE post_id::text=$1`],
          ["sociality_reactions", `DELETE FROM public.sociality_reactions WHERE post_id::text=$1`],
          ["sociality_post_saves", `DELETE FROM public.sociality_post_saves WHERE post_id::text=$1`],
          ["sociality_post_shares", `DELETE FROM public.sociality_post_shares WHERE post_id::text=$1`],
          ["sociality_media_export_jobs", `DELETE FROM public.sociality_media_export_jobs WHERE post_id::text=$1`],
          ["sociality_video_jobs", `DELETE FROM public.sociality_video_jobs WHERE post_id::text=$1`],
        ];
        for (const [relation, sql] of optionalDeletes) {
          const present = await client.query("SELECT to_regclass($1) IS NOT NULL AS present", [`public.${relation}`]);
          if (present.rows[0]?.present) await client.query(sql, [postId]);
        }
        await client.query(`DELETE FROM public.sociality_post_media WHERE post_id::text=$1`, [postId]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });

    return json({
      ok: true,
      deleted: true,
      cleanupPending: false,
      id: postId,
      deletedAt: snapshot.post.deleted_at,
      deletedMediaCount: (snapshot.media || []).length,
      message: "Publication et fichiers associés supprimés.",
    });
  } catch (error) {
    const diagnostic = {
      code: error?.code || "DATABASE_ERROR",
      relation: error?.table || String(error?.message || "").match(/relation\s+[\'"]([^\'"]+)[\'"]\s+does not exist/i)?.[1] || null,
    };
    console.error("SOCIALITY_POST_DELETE_FAILED", diagnostic);
    const status = Number.isInteger(error?.status) ? error.status : 503;
    const message = error?.code === "MEDIA_STORAGE_NOT_CONFIGURED"
      ? error.message
      : "Suppression impossible : le serveur n'a pas pu terminer le nettoyage. La publication reste masquée et la suppression pourra être réessayée.";
    return json({ ok: false, error: message, ...diagnostic }, status);
  }
}
