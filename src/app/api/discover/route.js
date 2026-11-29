import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("q") || "").trim().slice(0, 80);
  const requestedMode = String(url.searchParams.get("mode") || "recommended");
  const mode = ["recommended", "popular", "recent"].includes(requestedMode) ? requestedMode : "recommended";
  const pattern = query ? `%${query.replace(/[\\%_]/g, "\\$&")}%` : null;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      const postsResult = await client.query(
        `SELECT p.id, p.author_id, p.content, p.post_type, p.visibility, p.created_at,
                u.username, u.display_name, u.avatar_url,
                reactions.reactions_count, comments.comments_count,
                CASE WHEN $1 <> '' THEN EXISTS (
                  SELECT 1 FROM sociality_reactions mine WHERE mine.post_id=p.id AND mine.user_id::text=$1
                ) ELSE FALSE END AS liked_by_me,
                CASE WHEN $1 <> '' THEN (
                  SELECT mine.reaction FROM sociality_reactions mine WHERE mine.post_id=p.id AND mine.user_id::text=$1 LIMIT 1
                ) ELSE NULL END AS my_reaction
           FROM sociality_posts p
           JOIN sociality_users u ON u.id=p.author_id
           LEFT JOIN LATERAL (SELECT COUNT(*)::int AS reactions_count FROM sociality_reactions r WHERE r.post_id=p.id) reactions ON TRUE
           LEFT JOIN LATERAL (SELECT COUNT(*)::int AS comments_count FROM sociality_comments c WHERE c.post_id=p.id) comments ON TRUE
          WHERE p.status='published' AND p.visibility='public' AND u.status='active'
            AND ($2::text IS NULL OR p.content ILIKE $2 OR u.username ILIKE $2 OR u.display_name ILIKE $2)
          ORDER BY
            CASE WHEN $3='popular' THEN COALESCE(reactions.reactions_count,0) * 2 + COALESCE(comments.comments_count,0) ELSE 0 END DESC,
            CASE WHEN $3='recommended' AND $1<>'' AND EXISTS (
              SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$1 AND f.following_id::text=p.author_id::text
            ) THEN 1 ELSE 0 END DESC,
            p.created_at DESC
          LIMIT 36`,
        [viewerId, pattern, mode],
      );

      const creatorsResult = await client.query(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio,
                COUNT(f.follower_id)::int AS followers_count,
                CASE WHEN $1<>'' THEN EXISTS (SELECT 1 FROM sociality_follows mine WHERE mine.follower_id::text=$1 AND mine.following_id::text=u.id::text) ELSE FALSE END AS is_following
           FROM sociality_users u
           LEFT JOIN sociality_follows f ON f.following_id=u.id
          WHERE u.status='active' AND ($1='' OR u.id::text<>$1) AND ($2::text IS NULL OR u.username ILIKE $2 OR u.display_name ILIKE $2)
          GROUP BY u.id, u.username, u.display_name, u.avatar_url, u.bio, u.created_at
          ORDER BY followers_count DESC, u.created_at DESC LIMIT 12`,
        [viewerId, pattern],
      );

      const contentRows = await client.query(
        `SELECT p.content FROM sociality_posts p JOIN sociality_users u ON u.id=p.author_id
          WHERE p.status='published' AND p.visibility='public' AND u.status='active'
            AND p.created_at > NOW() - INTERVAL '30 days'
          ORDER BY p.created_at DESC LIMIT 500`,
      );
      const tagCounts = new Map();
      for (const row of contentRows.rows) {
        for (const match of String(row.content || "").matchAll(/#([\p{L}\p{N}_]{2,32})/gu)) {
          const tag = match[1].toLocaleLowerCase("fr-FR");
          tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
        }
      }
      const topics = [...tagCounts.entries()]
        .filter(([tag]) => !query || tag.includes(query.replace(/^#/, "").toLocaleLowerCase("fr-FR")))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 16)
        .map(([tag, postsCount]) => ({ tag, postsCount }));

      return json({
        ok: true,
        query,
        mode,
        posts: postsResult.rows,
        creators: creatorsResult.rows,
        topics,
        generatedAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_DISCOVER_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01"
      ? "Les tables nécessaires à Discover ne sont pas disponibles."
      : "Discover est momentanément indisponible." }, 503);
  }
}
