import { db, currentUser } from "../../../../../lib/server/sociality.js";
import { createPresignedMediaDownload, headMediaObject, readMediaRow, mediaResponse, mediaSignatureMatches } from "../../../../../lib/server/sociality-media.js";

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
                NULL::bytea AS media_data,p.author_id,p.visibility,p.status
           FROM sociality_post_media m JOIN sociality_posts p ON p.id::text=m.post_id
           JOIN sociality_users u ON u.id=p.author_id
          WHERE m.id=$1 AND u.status='active' AND p.status='published'
            AND (p.author_id::text=$2 OR p.visibility='public'
              OR (p.visibility='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
          LIMIT 1`, [String(mediaId), viewerId],
      );
      const row = result.rows[0];
      if (!row) return Response.json({ ok: false, error: "Média introuvable ou accès refusé." }, { status: 404 });
      if (row.storage_provider === "r2" || row.storage_provider === "neon") {
        if (!row.storage_key) return Response.json({ ok: false, error: "Référence de stockage absente." }, { status: 404 });
        const object = await headMediaObject(row.storage_key);
        if (!object) {
          return Response.json({
            ok: false,
            code: "MEDIA_OBJECT_NOT_FOUND",
            error: "Neon Object Storage ne trouve pas le fichier lié à cette publication. La référence existe dans SOCIALITY, mais l'objet est absent du bucket.",
          }, { status: 404 });
        }
        const expectedSize = Number(row.size_bytes || 0);
        if (expectedSize > 0 && Number.isFinite(object.size) && object.size > 0 && object.size !== expectedSize) {
          return Response.json({
            ok: false,
            code: "MEDIA_OBJECT_SIZE_MISMATCH",
            error: `Le fichier existe dans Neon, mais sa taille ne correspond pas aux métadonnées SOCIALITY (${object.size} octets reçus, ${expectedSize} attendus).`,
          }, { status: 409 });
        }
        const signed = await createPresignedMediaDownload({ key: row.storage_key, expiresIn: 3600, responseCacheControl: "private, max-age=300" });
        return new Response(null, { status: 302, headers: {
          Location: signed.url,
          "Cache-Control": "private, max-age=300",
          "Vary": "Cookie",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        } });
      }
      const bytes = await readMediaRow(row, "media_data");
      if (!bytes || !mediaSignatureMatches(bytes, row.mime_type)) return Response.json({ ok: false, error: "Fichier absent, altéré ou invalide dans le stockage objet." }, { status: 404 });
      return mediaResponse(bytes, row.mime_type, { etag: row.etag });
    });
  } catch (error) {
    console.error("SOCIALITY_POST_MEDIA_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return Response.json({ ok: false, error: error?.code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Média de publication indisponible." }, { status: 503 });
  }
}
