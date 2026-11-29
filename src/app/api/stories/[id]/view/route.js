import { db, json, currentUser } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function POST(request, context) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const viewerId = String(user.id);
      const story = await client.query(
        `SELECT s.id, s.author_id, s.audience
           FROM sociality_stories s JOIN sociality_users u ON u.id=s.author_id
          WHERE s.id::text=$1 AND s.expires_at>NOW() AND u.status='active'
            AND (s.audience='public' OR s.author_id::text=$2
              OR (s.audience='followers' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=s.author_id::text))
              OR (s.audience='close_friends' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=s.author_id::text AND cf.friend_id::text=$2)))`,
        [String(id), viewerId],
      );
      if (!story.rows.length) return json({ ok: false, error: "Story introuvable ou non accessible." }, 404);
      if (String(story.rows[0].author_id) !== viewerId) {
        await client.query(
          `INSERT INTO sociality_story_views (story_id, viewer_id) VALUES ($1,$2)
           ON CONFLICT (story_id,viewer_id) DO UPDATE SET viewed_at=EXCLUDED.viewed_at`,
          [String(id), viewerId],
        );
      }
      const count = await client.query("SELECT COUNT(*)::int AS views_count FROM sociality_story_views WHERE story_id=$1", [String(id)]);
      return json({ ok: true, seen: true, viewsCount: String(story.rows[0].author_id) === viewerId ? Number(count.rows[0]?.views_count || 0) : null });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_VIEW_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Enregistrement de la vue impossible." }, 503);
  }
}
