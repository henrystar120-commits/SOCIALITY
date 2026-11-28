import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(
        `SELECT s.id, s.author_id, s.content, s.created_at, s.expires_at,
                u.username, u.display_name, u.avatar_url
           FROM sociality_stories s
           JOIN sociality_users u ON u.id = s.author_id
          WHERE s.expires_at > NOW()
            AND u.status = 'active'
          ORDER BY s.created_at DESC
          LIMIT 100`,
      );
      return json({ ok: true, stories: result.rows });
    });
  } catch (error) {
    console.error("SOCIALITY_STORIES_GET_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Stories indisponibles." }, 503);
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Contenu de story invalide." }, 400);
  }
  const content = String(body?.content || "").trim();
  if (!content || content.length > 500) {
    return json({ ok: false, error: "Story invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `INSERT INTO sociality_stories (id, author_id, content)
         VALUES ($1, $2, $3)
         RETURNING id, author_id, content, created_at, expires_at`,
        [randomUUID(), user.id, content],
      );
      return json({ ok: true, story: result.rows[0] }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_CREATE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Création impossible." }, 503);
  }
}
