import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { getSocialityFiles, isUuid } from "../../../../lib/server/sociality-storage.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request, context) {
  const { id } = await context.params;
  if (!isUuid(id)) return json({ ok: false, error: "Fichier introuvable." }, 404);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const result = await client.query(
        `SELECT m.object_key
           FROM sociality_media_assets m
          WHERE m.id = $1::text
            AND m.status = 'ready'
            AND (
              m.owner_id = $2::text
              OR EXISTS (
                SELECT 1 FROM sociality_users u
                 WHERE u.avatar_url = '/api/media/' || m.id::text
                    OR u.profile_banner_url = '/api/media/' || m.id::text
              )
              OR EXISTS (
                SELECT 1 FROM sociality_posts p
                 WHERE p.author_id::text = m.owner_id
                   AND p.status = 'published'
                   AND p.deleted_at IS NULL
                   AND p.media_ids ? m.id::text
                   AND (
                     p.visibility = 'public'
                     OR (p.visibility = 'followers' AND EXISTS (
                       SELECT 1 FROM sociality_follows f
                        WHERE f.follower_id::text = $2::text AND f.following_id::text = p.author_id::text
                     ))
                   )
              )
              OR EXISTS (
                SELECT 1 FROM sociality_stories s
                 WHERE s.author_id::text = m.owner_id
                   AND s.media_id = m.id
                   AND s.expires_at > NOW()
                   AND (
                     s.author_id::text = $2::text
                     OR s.audience = 'public'
                     OR (s.audience = 'followers' AND EXISTS (
                       SELECT 1 FROM sociality_follows f
                        WHERE f.follower_id::text = $2::text AND f.following_id::text = s.author_id::text
                     ))
                   )
              )
              OR EXISTS (
                SELECT 1 FROM sociality_messages msg
                JOIN sociality_conversation_members cm ON cm.conversation_id::text = msg.conversation_id::text
                 WHERE msg.media_id::text = m.id::text AND cm.user_id::text = $2::text
              )
            )
          LIMIT 1`,
        [id, user.id],
      );
      if (!result.rows[0]) return json({ ok: false, error: "Fichier introuvable." }, 404);

      const signedUrl = await getSocialityFiles().url(result.rows[0].object_key, { expiresIn: 300 });
      return new Response(null, {
        status: 302,
        headers: {
          Location: signedUrl,
          "Cache-Control": "private, no-store, max-age=0",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        },
      });
    });
  } catch (error) {
    console.error("SOCIALITY_MEDIA_READ_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 250),
    });
    return json({ ok: false, error: "Lecture du média momentanément indisponible." }, 503);
  }
}
