import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const viewer = await currentUser(request, client).catch(() => null);
      const result = await client.query(
        `SELECT p.id, p.author_id, p.content, p.post_type, p.visibility, p.created_at,
                u.username, u.display_name, u.avatar_url,
                (SELECT COUNT(DISTINCT x.user_id) FROM sociality_reactions x WHERE x.post_id = p.id)::int AS reactions_count,
                (SELECT COUNT(*) FROM sociality_comments x WHERE x.post_id = p.id)::int AS comments_count,
                (SELECT mine.reaction FROM sociality_reactions mine
                  WHERE mine.post_id = p.id AND mine.user_id = $1
                  ORDER BY mine.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
                CASE WHEN $1 IS NULL THEN FALSE ELSE EXISTS (
                  SELECT 1 FROM sociality_reactions mine
                   WHERE mine.post_id = p.id AND mine.user_id = $1
                ) END AS liked_by_me
           FROM sociality_posts p
           JOIN sociality_users u ON u.id = p.author_id
          WHERE p.status = 'published'
            AND p.visibility = 'public'
            AND u.status = 'active'
          ORDER BY p.created_at DESC
          LIMIT 50`,
        [viewer?.id || null],
      );
      return json({ ok: true, posts: result.rows });
    });
  } catch (error) {
    console.error("SOCIALITY_POSTS_GET_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Publications indisponibles." }, 503);
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Contenu de publication invalide." }, 400);
  }
  const content = String(body?.content || "").trim();
  if (!content || content.length > 5000) {
    return json({ ok: false, error: "Publication invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `INSERT INTO sociality_posts
           (id, author_id, content, post_type, visibility, status)
         VALUES ($1, $2, $3, 'post', 'public', 'published')
         RETURNING id, author_id, content, post_type, visibility, status, created_at`,
        [randomUUID(), user.id, content],
      );
      return json({ ok: true, post: result.rows[0] }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_POST_CREATE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Publication impossible." }, 503);
  }
}
