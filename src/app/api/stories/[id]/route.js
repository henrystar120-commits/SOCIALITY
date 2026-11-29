import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request, context) {
  const { id } = await context.params;
  if (!id || id.length > 128) return json({ ok: false, error: "Story invalide." }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `DELETE FROM sociality_stories
          WHERE id = $1 AND author_id = $2
          RETURNING id`,
        [id, user.id],
      );
      if (!result.rows.length) return json({ ok: false, error: "Story introuvable ou suppression non autorisée." }, 404);
      return json({ ok: true, deleted: true, id: result.rows[0].id });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression de story impossible." }, 503);
  }
}
