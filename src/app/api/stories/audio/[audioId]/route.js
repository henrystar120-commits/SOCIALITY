import { db, currentUser } from "../../../../../lib/server/sociality.js";
import { readMediaRow, mediaResponse, mediaSignatureMatches } from "../../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { audioId } = await context.params;
  const url = new URL(request.url);
  const archiveMode = url.searchParams.get("archive") === "1";
  const highlightMode = url.searchParams.get("highlight") === "1";
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      const result = await client.query(
        `SELECT a.mime_type,a.audio_data,a.size_bytes,a.storage_provider,a.storage_key,a.etag
           FROM sociality_story_audio a JOIN sociality_stories s ON s.id::text=a.story_id
           JOIN sociality_users u ON u.id=s.author_id
          WHERE a.id=$1 AND u.status='active'
            AND (COALESCE(u.is_private,FALSE)=FALSE OR s.author_id::text=$2
              OR ($2<>'' AND EXISTS (SELECT 1 FROM sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$2 AND accepted_private_follow.following_id::text=s.author_id::text)))
            AND (s.expires_at>NOW() OR ($3::boolean=TRUE AND s.author_id::text=$2)
              OR ($4::boolean=TRUE AND EXISTS (SELECT 1 FROM sociality_story_highlights h WHERE h.story_id=s.id::text AND h.owner_id=s.author_id::text)))
            AND (s.author_id::text=$2 OR s.audience='public'
              OR (s.audience='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=s.author_id::text))
              OR (s.audience='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=s.author_id::text AND cf.friend_id::text=$2)))
          LIMIT 1`, [String(audioId), viewerId, archiveMode, highlightMode],
      );
      const row = result.rows[0];
      if (!row) return Response.json({ ok: false, error: "Audio introuvable ou accès refusé." }, { status: 404 });
      const bytes = await readMediaRow(row, "audio_data");
      if (!bytes || !mediaSignatureMatches(bytes, row.mime_type)) return Response.json({ ok: false, error: "Le fichier audio de cette Story est absent, altéré ou invalide." }, { status: 404 });
      return mediaResponse(bytes, row.mime_type, { etag: row.etag });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_AUDIO_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return Response.json({ ok: false, error: error?.code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Audio de story indisponible." }, { status: 503 });
  }
}
