import { db, currentUser } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { mediaId } = await context.params;
  const archiveMode = new URL(request.url).searchParams.get("archive") === "1";
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      const result = await client.query(
        `SELECT m.mime_type, m.media_data, m.size_bytes
           FROM sociality_story_media m
           JOIN sociality_stories s ON s.media_id = m.id
           JOIN sociality_users u ON u.id = s.author_id
          WHERE m.id = $1 AND u.status='active'
            AND (s.expires_at > NOW() OR ($3::boolean=TRUE AND s.author_id::text=$2))
            AND (s.author_id::text=$2 OR (NOT $3::boolean AND (
              s.audience='public'
              OR (s.audience='followers' AND $2 <> '' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=s.author_id::text))
              OR (s.audience='close_friends' AND $2 <> '' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=s.author_id::text AND cf.friend_id::text=$2))
            )))
          LIMIT 1`,
        [String(mediaId), viewerId, archiveMode],
      );
      const row = result.rows[0];
      if (!row) return Response.json({ ok: false, error: "Média introuvable." }, { status: 404 });
      return new Response(Buffer.from(row.media_data), {
        status: 200,
        headers: {
          "Content-Type": row.mime_type,
          "Content-Length": String(row.size_bytes),
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": "inline",
        },
      });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_MEDIA_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return Response.json({ ok: false, error: "Média de story indisponible." }, { status: 503 });
  }
}
