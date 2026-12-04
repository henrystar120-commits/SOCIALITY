import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { putMediaObject, safeFileName, deleteMediaObject, deleteProcessedVideoObjects } from "../../../../lib/server/sociality-media.js";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
      WHERE p.id::text=$1 AND p.author_id::text=$2 AND p.status='published' LIMIT 1`, [String(id), String(ownerId)],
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
  let commitIssued = false;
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
            WHERE id::text=$7 AND author_id::text=$8 AND status='published' RETURNING id`,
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
        commitIssued = true;
        await client.query("COMMIT");
        uploadedKeys.length = 0;
        for (const key of oldKeys) await deleteMediaObject(key).catch(() => {});
        return json({ ok: true, post: updatedPost });
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    // Do not remove replacement objects if PostgreSQL may have committed them.
    if (!commitIssued) {
      for (const key of uploadedKeys) await deleteMediaObject(key).catch(() => {});
    }
    const code = error?.code || "UNKNOWN";
    console.error("SOCIALITY_POST_UPDATE_FAILED", { code });
    return json({ ok: false, error: code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Modification de la publication non confirmée par le serveur.", code }, 503);
  }
}

export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const params = await context.params;
  const id = String(params?.id || "").trim();
  if (!id || id.length > 160) return json({ ok: false, error: "Identifiant de publication invalide." }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      await client.query("BEGIN");
      let storageKeys = [];
      let processedPrefixes = [];
      let alreadyDeleted = false;
      let deletedPostId = id;
      try {
        // Lock and resolve the real database row first. Do not rely on a status
        // predicate in the UPDATE: an own post may already be soft-deleted by
        // a previous attempt while its browser cache still shows it.
        const found = await client.query(
          `SELECT id, author_id, status
             FROM public.sociality_posts
            WHERE id::text = $1
            FOR UPDATE`,
          [id],
        );
        const post = found.rows[0];
        if (!post) {
          await client.query("ROLLBACK");
          return json({ ok: false, code: "POST_NOT_FOUND", error: "Cette publication n'existe plus sur le serveur." }, 404);
        }
        if (String(post.author_id) !== String(user.id)) {
          await client.query("ROLLBACK");
          return json({ ok: false, code: "POST_DELETE_FORBIDDEN", error: "Tu ne peux supprimer que tes propres publications." }, 403);
        }

        deletedPostId = String(post.id);
        alreadyDeleted = String(post.status || "").toLowerCase() === "deleted";

        const old = await client.query(
          `SELECT id, storage_provider, storage_key
             FROM public.sociality_post_media
            WHERE post_id = $1
            FOR UPDATE`,
          [deletedPostId],
        );
        const objectProviders = new Set(["r2", "neon", "s3", "object_storage", "neon_object_storage"]);
        storageKeys = [...new Set(old.rows
          .filter((row) => objectProviders.has(String(row.storage_provider || "").toLowerCase()) && row.storage_key)
          .map((row) => String(row.storage_key)))];
        const mediaIds = old.rows.map((row) => String(row.id)).filter(Boolean);
        if (mediaIds.length) {
          const jobs = await client.query(
            `SELECT id, owner_id, post_id, media_id
               FROM public.sociality_video_jobs
              WHERE media_id = ANY($1::text[])
              FOR UPDATE`,
            [mediaIds],
          );
          processedPrefixes = jobs.rows
            .filter((job) => job.id && job.owner_id && job.post_id && job.media_id)
            .map((job) => `processed/${job.owner_id}/${job.post_id}/${job.media_id}/${job.id}/`);
        }

        const updated = await client.query(
          `UPDATE public.sociality_posts
              SET status = 'deleted'
            WHERE id::text = $1 AND author_id::text = $2
            RETURNING id`,
          [deletedPostId, String(user.id)],
        );
        if (!updated.rows.length) {
          throw Object.assign(new Error("POST_DELETE_ROW_NOT_UPDATED"), { code: "POST_DELETE_ROW_NOT_UPDATED" });
        }

        // Removing the media rows also cascades to their processing jobs and
        // renditions. The post itself remains as a soft-deleted record.
        await client.query(
          `DELETE FROM public.sociality_post_media WHERE post_id = $1`,
          [deletedPostId],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }

      // Object deletion happens only after the database commit. A storage error
      // must not restore a post that is already deleted in PostgreSQL.
      const cleanup = await Promise.allSettled([
        ...storageKeys.map((key) => deleteMediaObject(key)),
        ...processedPrefixes.map((prefix) => deleteProcessedVideoObjects(prefix)),
      ]);
      const failedCleanup = cleanup.filter((result) => result.status === "rejected");
      for (const result of failedCleanup) {
        console.error("SOCIALITY_POST_OBJECT_DELETE_FAILED", {
          code: result.reason?.code || "UNKNOWN",
        });
      }

      return json({
        ok: true,
        deleted: true,
        alreadyDeleted,
        id: deletedPostId,
        storageCleanupPending: failedCleanup.length > 0,
      });
    });
  } catch (error) {
    console.error("SOCIALITY_POST_DELETE_FAILED", {
      code: error?.code || "UNKNOWN",
      constraint: error?.constraint || null,
    });
    return json({
      ok: false,
      code: error?.code || "POST_DELETE_FAILED",
      error: error?.code === "23503"
        ? "La suppression est bloquée par une dépendance de base de données. Les médias sont conservés."
        : "La suppression n'a pas pu être confirmée par le serveur.",
    }, 503);
  }
}
