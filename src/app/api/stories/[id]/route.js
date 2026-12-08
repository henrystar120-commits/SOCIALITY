import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { deleteMediaObject } from "../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export async function DELETE(request, context) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      let objectKeys = [];
      try {
        const media = await client.query(
          `SELECT m.storage_provider,m.storage_key FROM sociality_story_media m
             JOIN sociality_stories s ON s.media_id=m.id
            WHERE s.id::text=$1 AND s.author_id::text=$2 FOR UPDATE OF m`, [String(id), String(user.id)],
        );
        const audio = await client.query(
          `SELECT a.storage_provider,a.storage_key FROM sociality_story_audio a
             JOIN sociality_stories s ON s.id::text=a.story_id
            WHERE s.id::text=$1 AND s.author_id::text=$2 FOR UPDATE OF a`, [String(id), String(user.id)],
        );
        objectKeys = [...media.rows, ...audio.rows].filter((row) => row.storage_provider === "r2" && row.storage_key).map((row) => row.storage_key);
        await client.query("DELETE FROM sociality_story_responses WHERE story_id=$1", [String(id)]);
        await client.query("DELETE FROM sociality_story_highlights WHERE story_id=$1 AND owner_id=$2", [String(id), String(user.id)]);
        const deleted = await client.query(
          `DELETE FROM sociality_stories WHERE id::text=$1 AND author_id::text=$2 RETURNING media_id,audio_id`,
          [String(id), String(user.id)],
        );
        if (!deleted.rows.length) { await client.query("ROLLBACK"); return json({ ok: false, error: "Story introuvable ou accès refusé." }, 404); }
        await client.query("DELETE FROM sociality_story_views WHERE story_id=$1", [String(id)]);
        if (deleted.rows[0].media_id) await client.query("DELETE FROM sociality_story_media WHERE id=$1 AND owner_id=$2", [deleted.rows[0].media_id, String(user.id)]);
        if (deleted.rows[0].audio_id) await client.query("DELETE FROM sociality_story_audio WHERE id=$1 AND owner_id=$2", [deleted.rows[0].audio_id, String(user.id)]);
        await client.query("COMMIT");
        for (const key of objectKeys) await deleteMediaObject(key).catch((error) => console.error("SOCIALITY_STORY_OBJECT_DELETE_FAILED", { code: error?.code || "UNKNOWN" }));
        return json({ ok: true, deleted: true });
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression de la story impossible." }, 503);
  }
}
