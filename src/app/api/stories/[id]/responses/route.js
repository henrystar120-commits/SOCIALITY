import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../../../lib/server/profile-privacy.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

async function findAccessibleStory(client, storyId, userId) {
  const result = await client.query(
    `SELECT s.id, s.author_id, s.interactive
       FROM sociality_stories s JOIN sociality_users u ON u.id=s.author_id
      WHERE s.id::text=$1 AND s.expires_at>NOW() AND u.status='active'
        AND (s.author_id::text=$2 OR s.audience='public'
          OR (s.audience='followers' AND EXISTS (
            SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=s.author_id::text
          ))
          OR (s.audience='close_friends' AND EXISTS (
            SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=s.author_id::text AND cf.friend_id::text=$2
          )))`, [storyId, userId]);
  return result.rows[0] || null;
}

export async function GET(request, context) {
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const story = await findAccessibleStory(client, String(id), String(user.id));
      if (!story) return json({ ok: false, error: "Story introuvable ou non accessible." }, 404);
      const isOwner = String(story.author_id) === String(user.id);
      const interactive = story.interactive && typeof story.interactive === "object" ? story.interactive : {};
      const ownResult = await client.query(`SELECT response FROM sociality_story_responses WHERE story_id=$1 AND user_id=$2`, [String(id), String(user.id)]);
      const ownResponse = ownResult.rows[0]?.response || null;
      if (interactive.type === "question") {
        const countResult = await client.query(`SELECT COUNT(*)::int AS count FROM sociality_story_responses WHERE story_id=$1`, [String(id)]);
        const answersResult = isOwner ? await client.query(
          `SELECT r.user_id AS author_id,r.response->>'answer' AS answer,r.created_at,u.username,u.display_name,u.avatar_url
             FROM sociality_story_responses r JOIN sociality_users u ON u.id::text=r.user_id
            WHERE r.story_id=$1 ORDER BY r.created_at DESC LIMIT 100`, [String(id)]) : { rows: [] };
        const privacyByAuthor = await getProfilePrivacyContexts(client, user.id, answersResult.rows.map((row) => row.author_id));
        const answers = answersResult.rows.map((row) => {
          const privacy = privacyByAuthor.get(String(row.author_id));
          const safe = privacy ? redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, privacy)
            : { username: "membre_prive", display_name: "Membre privé", avatar_url: "" };
          return { answer: row.answer, created_at: row.created_at, username: safe.username, display_name: safe.display_name, avatar_url: safe.avatar_url };
        });
        return json({ ok: true, type: "question", count: Number(countResult.rows[0]?.count || 0),
          myResponse: ownResponse?.answer || null, answers });
      }
      if (!["poll", "quiz"].includes(interactive.type)) return json({ ok: true, type: interactive.type || "none", counts: {}, myResponse: null, correctOptionId: null });
      const countsResult = await client.query(`SELECT response->>'optionId' AS option_id, COUNT(*)::int AS count FROM sociality_story_responses WHERE story_id=$1 GROUP BY response->>'optionId'`, [String(id)]);
      const counts = Object.fromEntries(countsResult.rows.map((row) => [String(row.option_id), Number(row.count || 0)]));
      return json({ ok: true, type: interactive.type, counts, myResponse: ownResponse?.optionId || null,
        correctOptionId: (isOwner || ownResponse) && interactive.type === "quiz" ? interactive.correctOptionId || null : null });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_RESPONSES_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Réponses indisponibles." }, 503);
  }
}

export async function POST(request, context) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  let body = {};
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Réponse invalide." }, 400); }
  const optionId = String(body?.optionId || "");
  const answer = String(body?.answer || "").trim().slice(0, 400);
  if (optionId && !/^option-[1-4]$/.test(optionId)) return json({ ok: false, error: "Choix invalide." }, 400);
  if (!optionId && !answer) return json({ ok: false, error: "Écris une réponse." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const story = await findAccessibleStory(client, String(id), String(user.id));
      if (!story) return json({ ok: false, error: "Story introuvable ou non accessible." }, 404);
      const interactive = story.interactive && typeof story.interactive === "object" ? story.interactive : {};
      if (String(story.author_id) === String(user.id)) return json({ ok: false, error: "Le propriétaire ne peut pas répondre à son propre sticker." }, 403);
      if (interactive.type === "question") {
        if (!answer) return json({ ok: false, error: "Écris une réponse avant d'envoyer." }, 400);
        await client.query(
          `INSERT INTO sociality_story_responses (story_id,user_id,response) VALUES ($1,$2,$3::jsonb)
           ON CONFLICT (story_id,user_id) DO UPDATE SET response=EXCLUDED.response,updated_at=NOW()`,
          [String(id), String(user.id), JSON.stringify({ answer })],
        );
        const countResult = await client.query(`SELECT COUNT(*)::int AS count FROM sociality_story_responses WHERE story_id=$1`, [String(id)]);
        return json({ ok: true, type: "question", myResponse: answer, count: Number(countResult.rows[0]?.count || 0) });
      }
      if (!["poll", "quiz"].includes(interactive.type) || !Array.isArray(interactive.options) || !interactive.options.some((option) => option.id === optionId)) {
        return json({ ok: false, error: "Cette story ne contient pas de choix disponible." }, 409);
      }
      await client.query(
        `INSERT INTO sociality_story_responses (story_id,user_id,response) VALUES ($1,$2,$3::jsonb)
         ON CONFLICT (story_id,user_id) DO UPDATE SET response=EXCLUDED.response,updated_at=NOW()`,
        [String(id), String(user.id), JSON.stringify({ optionId })],
      );
      const countsResult = await client.query(`SELECT response->>'optionId' AS option_id, COUNT(*)::int AS count FROM sociality_story_responses WHERE story_id=$1 GROUP BY response->>'optionId'`, [String(id)]);
      const counts = Object.fromEntries(countsResult.rows.map((row) => [String(row.option_id), Number(row.count || 0)]));
      return json({ ok: true, type: interactive.type, counts, myResponse: optionId,
        correctOptionId: interactive.type === "quiz" ? interactive.correctOptionId || null : null,
        isCorrect: interactive.type === "quiz" ? optionId === interactive.correctOptionId : null });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_RESPONSES_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703" ? "Exécute la migration consolidée V35 dans Neon." : "Enregistrement du choix impossible." }, 503);
  }
}
