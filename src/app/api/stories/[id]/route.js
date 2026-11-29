import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function DELETE(request, context) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      try {
        await client.query("DELETE FROM sociality_story_responses WHERE story_id=$1", [String(id)]);
        await client.query("DELETE FROM sociality_story_highlights WHERE story_id=$1 AND owner_id=$2", [String(id), String(user.id)]);
        const deleted = await client.query(
          `DELETE FROM sociality_stories WHERE id::text = $1 AND author_id::text = $2 RETURNING media_id, audio_id`,
          [String(id), String(user.id)],
        );
        if (!deleted.rows.length) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Story introuvable ou accès refusé." }, 404);
        }
        const mediaId = deleted.rows[0].media_id;
        const audioId = deleted.rows[0].audio_id;
        await client.query("DELETE FROM sociality_story_views WHERE story_id = $1", [String(id)]);
        if (mediaId) await client.query("DELETE FROM sociality_story_media WHERE id = $1 AND owner_id = $2", [mediaId, String(user.id)]);
        if (audioId) await client.query("DELETE FROM sociality_story_audio WHERE id = $1 AND owner_id = $2", [audioId, String(user.id)]);
        await client.query("COMMIT");
        return json({ ok: true, deleted: true });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression de la story impossible." }, 503);
  }
}
