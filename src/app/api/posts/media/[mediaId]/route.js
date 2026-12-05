import { db, currentUser } from "../../../../../lib/server/sociality.js";
import { createPresignedMediaDownload, getMediaObjectStream, headMediaObject, readMediaRow, mediaResponse, mediaSignatureMatches } from "../../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { mediaId } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      const result = await client.query(
        `SELECT m.id,m.mime_type,m.size_bytes,m.storage_provider,m.storage_key,m.etag,
                CASE WHEN COALESCE(m.storage_provider,'legacy_bytea') NOT IN ('r2','neon')
                     THEN m.media_data ELSE NULL::bytea END AS media_data,
                p.author_id,p.visibility,p.status
           FROM public.sociality_post_media m JOIN public.sociality_posts p ON p.id::text=m.post_id
           JOIN public.sociality_users u ON u.id=p.author_id
          WHERE m.id=$1 AND u.status='active' AND p.status='published' AND p.deleted_at IS NULL
            AND (COALESCE(u.is_private,FALSE)=FALSE OR p.author_id::text=$2
              OR ($2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$2 AND accepted_private_follow.following_id::text=p.author_id::text)))
            AND (p.author_id::text=$2 OR p.visibility='public'
              OR (p.visibility='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM public.sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
          LIMIT 1`, [String(mediaId), viewerId],
      );
      const row = result.rows[0];
      if (!row) return Response.json({ ok: false, error: "Média introuvable ou accès refusé." }, { status: 404 });
      const isLegacyBytea = String(row.storage_provider || "").toLowerCase() === "legacy_bytea";
      const usesObjectStorage = !isLegacyBytea && Boolean(row.storage_key);
      const rawMode = new URL(request.url).searchParams.get("raw") === "1";
      if (usesObjectStorage && rawMode) {
        // Same-origin, authenticated stream for the in-app photo editor. The
        // editor must never receive a storage credential or depend on CORS to
        // read the private object from the browser canvas.
        const object = await getMediaObjectStream(row.storage_key);
        if (!object?.body) return Response.json({ ok: false, error: "Fichier introuvable dans le stockage objet.", code: "MEDIA_OBJECT_NOT_FOUND" }, { status: 404 });
        return new Response(object.body, { status: object.status || 200, headers: {
          "Content-Type": row.mime_type || "application/octet-stream",
          ...(object.contentLength ? { "Content-Length": String(object.contentLength) } : {}),
          "Content-Disposition": "inline",
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-site",
          "Referrer-Policy": "no-referrer",
          "Vary": "Cookie, Authorization",
          ...(object.etag ? { ETag: `\"${String(object.etag).replaceAll('\"', '')}\"` } : {}),
        } });
      }
      if (usesObjectStorage) {
        if (!row.storage_key) return Response.json({ ok: false, error: "Référence de stockage absente." }, { status: 404 });
        const object = await headMediaObject(row.storage_key);
        if (!object) {
          return Response.json({ ok: false, error: "Fichier introuvable dans Neon Object Storage.", code: "MEDIA_OBJECT_NOT_FOUND" }, { status: 404 });
        }
        // Some S3-compatible HEAD responses omit Content-Length, and old rows
        // may contain stale size metadata. A size mismatch alone is not proof
        // that the object is missing; preserve access and leave a diagnostic.
        if (Number(row.size_bytes) > 0 && object.size != null && object.size !== Number(row.size_bytes)) {
          console.warn("SOCIALITY_MEDIA_SIZE_METADATA_MISMATCH", {
            mediaId: String(row.id), databaseBytes: Number(row.size_bytes), objectBytes: object.size,
          });
        }
        const signed = await createPresignedMediaDownload({ key: row.storage_key, expiresIn: 3600, responseCacheControl: "private, max-age=300" });
        return new Response(null, { status: 302, headers: {
          Location: signed.url,
          "Cache-Control": "private, max-age=120",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
          "Vary": "Cookie, Authorization",
        } });
      }
      const bytes = await readMediaRow(row, "media_data");
      if (!bytes || !mediaSignatureMatches(bytes, row.mime_type)) return Response.json({ ok: false, error: "Fichier absent, altéré ou invalide dans le stockage objet." }, { status: 404 });
      return mediaResponse(bytes, row.mime_type, { etag: row.etag });
    });
  } catch (error) {
    const code = error?.code || "MEDIA_STORAGE_ERROR";
    const relation = error?.table || String(error?.message || "").match(/relation\s+[\'\"]([^\'\"]+)[\'\"]\s+does not exist/i)?.[1] || null;
    console.error("SOCIALITY_POST_MEDIA_GET_FAILED", { code, relation });
    return Response.json({ ok: false, error: error?.code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Média de publication indisponible.", code, relation }, { status: 503 });
  }
}
