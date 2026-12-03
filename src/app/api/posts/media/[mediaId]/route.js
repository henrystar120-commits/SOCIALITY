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
        if (!object || (Number(row.size_bytes) > 0 && object.size !== Number(row.size_bytes))) {
          return Response.json({ ok: false, error: "Fichier absent ou incomplet dans Neon Object Storage." }, { status: 404 });
        }
        const signed = await createPresignedMediaDownload({ key: row.storage_key, expiresIn: 3600 });
        return new Response(null, { status: 302, headers: {
          Location: signed.url,
          "Cache-Control": "private, no-store, max-age=0",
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
