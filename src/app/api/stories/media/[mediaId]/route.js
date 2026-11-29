import { db, currentUser } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { mediaId } = await context.params;
  const mediaUrl = new URL(request.url);
  const archiveMode = mediaUrl.searchParams.get("archive") === "1";
  const highlightMode = mediaUrl.searchParams.get("highlight") === "1";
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
            AND (s.expires_at > NOW()
              OR ($3::boolean=TRUE AND s.author_id::text=$2)
              OR ($4::boolean=TRUE AND EXISTS (SELECT 1 FROM sociality_story_highlights h WHERE h.story_id=s.id::text)))
            AND (s.author_id::text=$2 OR s.audience='public'
              OR (s.audience='followers' AND $2 <> '' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=s.author_id::text))
              OR (s.audience='close_friends' AND $2 <> '' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=s.author_id::text AND cf.friend_id::text=$2)))
          LIMIT 1`,
        [String(mediaId), viewerId, archiveMode, highlightMode],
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
