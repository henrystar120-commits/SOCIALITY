import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { putMediaObject, safeFileName, deleteMediaObject } from "../../../lib/server/sociality-media.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { findMissingPublicRelations, findMissingPublicColumns, postgresDiagnostic } from "../../../lib/server/sociality-diagnostics.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function cleanupOnlyUnreferencedUploadedKeys(keys) {
  const uniqueKeys = [...new Set((keys || []).filter((key) => typeof key === "string" && key))];
  if (!uniqueKeys.length) return { deleted: 0, preserved: 0, uncertain: false };
  // A COMMIT response can be lost after PostgreSQL has committed. Never delete
  // an object until the database confirms that no committed row references it.
  try {
    const referenced = await db(async (client) => client.query(
      `SELECT storage_key FROM public.sociality_post_media WHERE storage_key=ANY($1::text[])`,
      [uniqueKeys],
    ));
    const inUse = new Set(referenced.rows.map((row) => String(row.storage_key)));
    const orphaned = uniqueKeys.filter((key) => !inUse.has(key));
    const results = await Promise.allSettled(orphaned.map((key) => deleteMediaObject(key)));
    return { deleted: results.filter((result) => result.status === "fulfilled").length, preserved: inUse.size, uncertain: results.some((result) => result.status === "rejected") };
  } catch (error) {
    // Preserve objects on an ambiguous DB outage; a later orphan sweep can
    // safely remove them. Data loss is worse than a temporary orphan.
    console.warn("SOCIALITY_MEDIA_CLEANUP_DEFERRED", { code: error?.code || "DATABASE_UNAVAILABLE", count: uniqueKeys.length });
    return { deleted: 0, preserved: uniqueKeys.length, uncertain: true };
  }
}

const MAX_FILES = 6;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_TOTAL_BYTES = 80 * 1024 * 1024;
const VISIBILITIES = new Set(["public", "followers", "close_friends", "private"]);
const FEED_REQUIRED_RELATIONS = [
  "sociality_users", "sociality_sessions", "sociality_posts", "sociality_post_media", "sociality_reactions",
  "sociality_comments", "sociality_follows", "sociality_close_friends",
  "sociality_user_identity_badges", "sociality_post_saves", "sociality_post_shares",
  "sociality_profile_field_privacy", "sociality_video_jobs",
];

const FEED_REQUIRED_COLUMNS = {
  sociality_users: ["id", "email", "username", "display_name", "avatar_url", "bio", "role", "status", "created_at", "account_type", "subscription_tier", "verification_status", "profile_banner_media_id", "profile_links", "profile_sections", "profile_customization"],
  sociality_sessions: ["user_id", "token_hash", "expires_at"],
  sociality_posts: ["id", "author_id", "content", "post_type", "visibility", "status", "created_at", "category", "hashtags", "mentions", "location", "download_allowed", "premium_no_watermark_allowed", "deleted_at"],
  sociality_post_media: ["id", "post_id", "owner_id", "media_type", "mime_type", "file_name", "storage_provider", "storage_key", "size_bytes", "position", "created_at", "processing_status", "media_data"],
  sociality_reactions: ["post_id", "user_id", "reaction", "created_at"],
  sociality_comments: ["id", "post_id", "author_id", "content", "created_at"],
  sociality_follows: ["follower_id", "following_id"],
  sociality_close_friends: ["owner_id", "friend_id"],
  sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
  sociality_post_saves: ["user_id", "post_id", "created_at"],
  sociality_post_shares: ["id", "user_id", "post_id", "share_target", "created_at"],
  sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
  sociality_video_jobs: ["media_id", "status", "manifest_key", "created_at"],
};

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function cleanList(value, prefix, limit = 20) {
  const source = Array.isArray(value) ? value : String(value || "").split(/[\s,;]+/);
  return [...new Set(source.map((item) => String(item || "").trim().replace(new RegExp(`^${prefix}`), "").toLowerCase())
    .filter((item) => /^[\p{L}\p{N}_.-]{1,40}$/u.test(item)))].slice(0, limit);
}

function detectMediaType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: "image", mime: "image/jpeg" };
  if (bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => bytes[i] === v)) return { type: "image", mime: "image/png" };
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0,4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8,12)).toString("ascii") === "WEBP") return { type: "image", mime: "image/webp" };
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(4,8)).toString("ascii") === "ftyp") return { type: "video", mime: "video/mp4" };
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { type: "video", mime: "video/webm" };
  return null;
}

function normalizeVisibility(value) {
  const raw = String(value || "public").trim().toLowerCase();
  const mapped = ({ "abonnés": "followers", abonnes: "followers", "amis proches": "close_friends", privé: "private", prive: "private", public: "public" })[raw] || raw;
  return VISIBILITIES.has(mapped) ? mapped : "public";
}

async function parseRequest(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    return {
      content: String(form.get("content") || "").trim(),
      visibility: normalizeVisibility(form.get("visibility")),
      category: String(form.get("category") || "Tout").trim().slice(0, 40) || "Tout",
      hashtags: cleanList(form.get("hashtags"), "#"),
      mentions: cleanList(form.get("mentions"), "@"),
      location: String(form.get("location") || "").trim().slice(0, 120),
      replaceMedia: String(form.get("replaceMedia") || "false") === "true",
      files: form.getAll("media").filter((file) => file && typeof file.arrayBuffer === "function" && Number(file.size) > 0),
    };
  }
  const body = await request.json();
  return {
    content: String(body?.content || "").trim(), visibility: normalizeVisibility(body?.visibility),
    category: String(body?.category || "Tout").trim().slice(0, 40) || "Tout",
    hashtags: cleanList(body?.hashtags ?? body?.tags, "#"), mentions: cleanList(body?.mentions, "@"),
    location: String(body?.location || "").trim().slice(0, 120),
    replaceMedia: body?.replaceMedia === true, files: [],
  };
}

async function validateFiles(files) {
  if (files.length > MAX_FILES) throw Object.assign(new Error(`Six médias maximum par publication.`), { status: 413 });
  let total = 0;
  const checked = [];
  for (const file of files) {
    if (!Number.isFinite(file.size) || file.size < 16) throw Object.assign(new Error("Un fichier sélectionné est vide ou invalide."), { status: 400 });
    total += file.size;
    if (total > MAX_TOTAL_BYTES) throw Object.assign(new Error("La taille totale des médias dépasse 80 Mo."), { status: 413 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength !== file.size) throw Object.assign(new Error("Un fichier média est incomplet. Réimporte-le."), { status: 400 });
    const detected = detectMediaType(bytes);
    if (!detected) throw Object.assign(new Error("Format non accepté : utilise JPG, PNG, WebP, MP4 ou WebM."), { status: 415 });
    const maximum = detected.type === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (bytes.byteLength > maximum) throw Object.assign(new Error(detected.type === "video" ? "Une vidéo ne peut pas dépasser 50 Mo." : "Une image ne peut pas dépasser 20 Mo."), { status: 413 });
    checked.push({ file, bytes, ...detected });
  }
  return checked;
}

async function selectPost(client, postId, viewerId) {
  const result = await client.query(
    `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,
            p.category,p.hashtags,p.mentions,p.location,p.download_allowed,p.premium_no_watermark_allowed,
            u.username,u.display_name,u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
            COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
              FROM public.sociality_user_identity_badges b WHERE b.user_id=u.id
                AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
            (SELECT COUNT(DISTINCT r.user_id)::int FROM public.sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
            (SELECT COUNT(*)::int FROM public.sociality_comments c WHERE c.post_id=p.id) AS comments_count,
            (SELECT r.reaction FROM public.sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$2 ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
            COALESCE((SELECT json_agg(json_build_object('id',m.id,'url','/api/posts/media/' || m.id,
              'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
              ORDER BY m.position,m.created_at) FROM public.sociality_post_media m WHERE m.post_id=p.id::text),'[]'::json) AS media_items
       FROM public.sociality_posts p JOIN public.sociality_users u ON u.id=p.author_id
      WHERE p.id::text=$1 AND p.status='published' AND p.deleted_at IS NULL
        AND (COALESCE(u.is_private,FALSE)=FALSE OR p.author_id::text=$2
          OR ($2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$2 AND accepted_private_follow.following_id::text=p.author_id::text)))
        AND (p.author_id::text=$2 OR p.visibility='public'
          OR (p.visibility='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
          OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM public.sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
      LIMIT 1`, [String(postId), String(viewerId || "")],
  );
  return result.rows[0] || null;
}

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const rawLimit = Number.parseInt(url.searchParams.get("limit") || "60", 10);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(60, rawLimit)) : 60;
    let cursor = null;
    const token = url.searchParams.get("cursor");
    if (token) {
      try {
        cursor = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
        if (!cursor || typeof cursor.createdAt !== "string" || !Number.isFinite(Date.parse(cursor.createdAt)) || typeof cursor.id !== "string" || cursor.id.length > 160) cursor = null;
      } catch { cursor = null; }
      if (!cursor) return json({ ok: false, error: "Curseur de pagination invalide.", code: "INVALID_CURSOR" }, 400);
    }
    return await db(async (client) => {
      const missingRelations = await findMissingPublicRelations(client, FEED_REQUIRED_RELATIONS);
      if (missingRelations.length) {
        console.error("SOCIALITY_POSTS_SCHEMA_INCOMPLETE", { missingRelations });
        return json({ ok: false, error: "Le schéma du fil SOCIALITY est incomplet.", code: "42P01", missingRelations }, 503);
      }
      const missingColumns = await findMissingPublicColumns(client, FEED_REQUIRED_COLUMNS);
      if (missingColumns.length) {
        console.error("SOCIALITY_FEED_SCHEMA_COLUMNS_INCOMPLETE", { missingColumns });
        return json({ ok: false, error: "Des colonnes nécessaires au fil SOCIALITY sont absentes.", code: "42703", missingColumns }, 503);
      }
      const viewer = await currentUser(request, client);
      const viewerId = viewer?.id ? String(viewer.id) : "";
      const result = await client.query(
        `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,
                p.category,p.hashtags,p.mentions,p.location,p.download_allowed,p.premium_no_watermark_allowed,
                u.username,u.display_name,u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM public.sociality_user_identity_badges b WHERE b.user_id=u.id AND b.badge_key IS NOT NULL
                    AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                (SELECT COUNT(DISTINCT r.user_id)::int FROM public.sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
                (SELECT COUNT(*)::int FROM public.sociality_comments c WHERE c.post_id=p.id) AS comments_count,
                (SELECT COUNT(*)::int FROM public.sociality_post_shares sh WHERE sh.post_id=p.id) AS shares_count,
                (SELECT r.reaction FROM public.sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$1 ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
                CASE WHEN $1='' THEN FALSE ELSE EXISTS (SELECT 1 FROM public.sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$1) END AS liked_by_me,
                CASE WHEN $1='' THEN FALSE ELSE EXISTS (SELECT 1 FROM public.sociality_post_saves s WHERE s.post_id=p.id AND s.user_id::text=$1) END AS saved_by_me,
                COALESCE((SELECT json_agg(json_build_object('id',m.id,
                  'url',CASE WHEN completed_job.status='completed' AND completed_job.manifest_key IS NOT NULL
                    THEN '/api/video/stream/' || m.id || '?file=master.m3u8' ELSE '/api/posts/media/' || m.id END,
                  'original_url','/api/posts/media/' || m.id,
                  'compatible_url',CASE WHEN completed_job.status='completed' AND completed_job.manifest_key IS NOT NULL
                    THEN '/api/video/stream/' || m.id || '?file=compatibility%2Fplayback.mp4' ELSE NULL END,
                  'processing_status',COALESCE(latest_job.status,m.processing_status,'not_requested'),
                  'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
                  ORDER BY m.position,m.created_at)
                  FROM public.sociality_post_media m
                  LEFT JOIN LATERAL (
                    SELECT vj.status,vj.manifest_key FROM public.sociality_video_jobs vj
                    WHERE vj.media_id=m.id AND vj.status='completed' AND vj.manifest_key IS NOT NULL
                    ORDER BY vj.created_at DESC LIMIT 1
                  ) completed_job ON TRUE
                  LEFT JOIN LATERAL (
                    SELECT vj.status FROM public.sociality_video_jobs vj
                    WHERE vj.media_id=m.id ORDER BY vj.created_at DESC LIMIT 1
                  ) latest_job ON TRUE
                  WHERE m.post_id=p.id::text),'[]'::json) AS media_items
           FROM public.sociality_posts p JOIN public.sociality_users u ON u.id=p.author_id
          WHERE p.status='published' AND p.deleted_at IS NULL AND u.status='active'
            AND ($2::timestamptz IS NULL OR (p.created_at,p.id::text) < ($2::timestamptz,$3::text))
            AND (COALESCE(u.is_private,FALSE)=FALSE OR p.author_id::text=$1
              OR ($1<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$1 AND accepted_private_follow.following_id::text=p.author_id::text)))
            AND (p.author_id::text=$1 OR p.visibility='public'
              OR (p.visibility='followers' AND $1<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$1 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND $1<>'' AND EXISTS (SELECT 1 FROM public.sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$1)))
          ORDER BY p.created_at DESC,p.id::text DESC LIMIT $4`,
        [viewerId, cursor?.createdAt || null, cursor?.id || null, limit],
      );
      const privacyByAuthor = await getProfilePrivacyContexts(client, viewerId, result.rows.map((row) => row.author_id));
      const posts = result.rows.flatMap((row) => {
        const privacy = privacyByAuthor.get(String(row.author_id));
        if (privacy && !privacy.canView("posts")) return [];
        if (!privacy) return [row];
        return [{
          ...row,
          ...redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, privacy),
          account_type: privacy.canView("account_type") ? row.account_type : "personal",
          location: privacy.canView("location") ? row.location : null,
        }];
      });
      const last = result.rows.at(-1);
      const nextCursor = result.rows.length === limit && last
        ? Buffer.from(JSON.stringify({ createdAt: new Date(last.created_at).toISOString(), id: String(last.id) })).toString("base64url")
        : null;
      const deletedResult = await client.query(
        `SELECT id::text AS id FROM public.sociality_posts WHERE deleted_at IS NOT NULL`,
      );
      return json({ ok: true, posts, nextCursor, hasMore: Boolean(nextCursor), deletedPostIds: deletedResult.rows.map((row) => row.id) });
    });
  } catch (error) {
    const diagnostic = postgresDiagnostic(error);
    console.error("SOCIALITY_POSTS_GET_FAILED", diagnostic);
    return json({ ok: false, error: "Publications momentanément indisponibles.", ...diagnostic }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let payload;
  try { payload = await parseRequest(request); } catch { return json({ ok: false, error: "Données de publication invalides." }, 400); }
  let checkedFiles;
  try { checkedFiles = await validateFiles(payload.files); } catch (error) { return json({ ok: false, error: error.message, code: error.status }, error.status || 400); }
  if (!payload.content && !checkedFiles.length) return json({ ok: false, error: "Ajoute un texte ou un média avant de publier." }, 400);
  if (payload.content.length > 5000) return json({ ok: false, error: "La description ne peut pas dépasser 5 000 caractères." }, 400);

  const uploadedKeys = [];
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const postId = randomUUID();
      const uploaded = [];
      for (let index = 0; index < checkedFiles.length; index += 1) {
        const item = checkedFiles[index];
        const mediaId = randomUUID();
        const key = `posts/${String(user.id)}/${postId}/${mediaId}-${safeFileName(item.file.name)}`;
        const stored = await putMediaObject({ key, bytes: item.bytes, mimeType: item.mime, metadata: { ownerId: user.id, postId, mediaId, kind: "post" } });
        uploadedKeys.push(key);
        uploaded.push({ id: mediaId, key, stored, item, position: index });
      }
      await client.query("BEGIN");
      try {
        await client.query(
          `INSERT INTO public.sociality_posts (id,author_id,content,post_type,visibility,status,category,hashtags,mentions,location)
           VALUES ($1,$2,$3,'post',$4,'published',$5,$6::jsonb,$7::jsonb,$8)`,
          [postId, user.id, payload.content, payload.visibility, payload.category, JSON.stringify(payload.hashtags), JSON.stringify(payload.mentions), payload.location || null],
        );
        for (const entry of uploaded) {
          await client.query(
            `INSERT INTO public.sociality_post_media (id,post_id,owner_id,media_type,mime_type,file_name,storage_provider,storage_key,etag,size_bytes,position)
             VALUES ($1,$2,$3,$4,$5,$6,'r2',$7,$8,$9,$10)`,
            [entry.id, postId, String(user.id), entry.item.type, entry.item.mime, safeFileName(entry.item.file.name), entry.key, entry.stored.etag, entry.item.bytes.byteLength, entry.position],
          );
          if (entry.item.type === "video") {
            const jobId = randomUUID();
            const settings = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1");
            const configuredAttempts = Number(settings.rows[0]?.settings?.maxAttempts);
            const maxAttempts = Number.isInteger(configuredAttempts) ? Math.max(1, Math.min(10, configuredAttempts)) : 3;
            await client.query(
              `INSERT INTO public.sociality_video_jobs(id,media_id,post_id,owner_id,requested_by,mode,status,stage,max_attempts)
               VALUES($1,$2,$3,$4,$4,'standard','queued','queued',$5)`,
              [jobId, entry.id, postId, String(user.id), maxAttempts],
            );
            await client.query("UPDATE public.sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1", [entry.id, jobId]);
          }
        }
        const post = await selectPost(client, postId, user.id);
        if (!post) throw Object.assign(new Error("La publication n’a pas pu être relue après son enregistrement."), { code: "POST_READBACK_FAILED" });
        await client.query("COMMIT");
        uploadedKeys.length = 0;
        return json({ ok: true, post }, 201);
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    await cleanupOnlyUnreferencedUploadedKeys(uploadedKeys);
    const code = error?.code || "UNKNOWN";
    console.error("SOCIALITY_POST_CREATE_FAILED", { code });
    if (code === "MEDIA_STORAGE_NOT_CONFIGURED") return json({ ok: false, error: error.message, code }, 503);
    if (code === "42P01" || code === "42703") return json({ ok: false, error: "Le schéma des publications multimédias est incomplet. Exécute la migration consolidée V35 dans Neon.", code }, 503);
    return json({ ok: false, error: "La publication et ses médias n'ont pas été confirmés par Neon. Rien n'a été publié.", code }, 503);
  }
}
