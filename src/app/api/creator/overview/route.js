import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const [summaryResult, topPostsResult, dailyResult] = await Promise.all([
        client.query(
          `SELECT
             (SELECT COUNT(*)::int FROM sociality_posts p
               WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL) AS posts,
             (SELECT COUNT(DISTINCT (r.post_id, r.user_id))::int
                FROM sociality_reactions r
                JOIN sociality_posts p ON p.id = r.post_id
               WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL) AS reactions,
             (SELECT COUNT(*)::int
                FROM sociality_comments c
                JOIN sociality_posts p ON p.id = c.post_id
               WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL) AS comments,
             (SELECT COUNT(DISTINCT f.follower_id)::int
                FROM sociality_follows f WHERE f.following_id::text = $1::text) AS followers`,
          [user.id],
        ),
        client.query(
          `SELECT p.id, p.content, p.created_at,
                  (SELECT COUNT(DISTINCT (r.post_id, r.user_id))::int
                     FROM sociality_reactions r WHERE r.post_id = p.id) AS reactions,
                  (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id = p.id) AS comments
             FROM sociality_posts p
            WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL
            ORDER BY p.created_at DESC
            LIMIT 5`,
          [user.id],
        ),
        client.query(
          `WITH days AS (
             SELECT generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, INTERVAL '1 day')::date AS day
           ),
           daily_posts AS (
             SELECT p.created_at::date AS day, COUNT(*)::int AS total
               FROM sociality_posts p
              WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL
                AND p.created_at >= CURRENT_DATE - INTERVAL '29 days'
              GROUP BY p.created_at::date
           ),
           daily_reactions AS (
             SELECT r.created_at::date AS day,
                    COUNT(DISTINCT (r.post_id, r.user_id))::int AS total
               FROM sociality_reactions r
               JOIN sociality_posts p ON p.id = r.post_id
              WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL
                AND r.created_at >= CURRENT_DATE - INTERVAL '29 days'
              GROUP BY r.created_at::date
           ),
           daily_comments AS (
             SELECT c.created_at::date AS day, COUNT(*)::int AS total
               FROM sociality_comments c
               JOIN sociality_posts p ON p.id = c.post_id
              WHERE p.author_id = $1 AND p.status = 'published' AND p.deleted_at IS NULL
                AND c.created_at >= CURRENT_DATE - INTERVAL '29 days'
              GROUP BY c.created_at::date
           )
           SELECT to_char(days.day, 'YYYY-MM-DD') AS day,
                  COALESCE(daily_posts.total, 0)::int AS posts,
                  COALESCE(daily_reactions.total, 0)::int AS reactions,
                  COALESCE(daily_comments.total, 0)::int AS comments
             FROM days
             LEFT JOIN daily_posts ON daily_posts.day = days.day
             LEFT JOIN daily_reactions ON daily_reactions.day = days.day
             LEFT JOIN daily_comments ON daily_comments.day = days.day
            ORDER BY days.day ASC`,
          [user.id],
        ),
      ]);

      const summary = summaryResult.rows[0] || {};
      return json({
        ok: true,
        summary: {
          posts: Number(summary.posts || 0),
          reactions: Number(summary.reactions || 0),
          comments: Number(summary.comments || 0),
          followers: Number(summary.followers || 0),
        },
        topPosts: topPostsResult.rows.map((row) => ({
          id: String(row.id),
          content: String(row.content || "").slice(0, 160),
          createdAt: row.created_at,
          reactions: Number(row.reactions || 0),
          comments: Number(row.comments || 0),
        })),
        daily: dailyResult.rows,
        availability: {
          views: false,
          reach: false,
          watchTime: false,
          completionRate: false,
          note: "Les vues, la portée et le temps de visionnage ne sont pas comptabilisés par les événements serveur disponibles.",
        },
        generatedAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_CREATOR_OVERVIEW_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Statistiques créateur momentanément indisponibles." }, 503);
  }
}
