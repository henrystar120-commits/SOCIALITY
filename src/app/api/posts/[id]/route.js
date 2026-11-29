import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request, context) {
  const { id } = await context.params;
  if (!id || String(id).length > 128) return json({ ok: false, error: "Publication invalide." }, 400);

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Données de publication invalides." }, 400); }
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!content || content.length > 5000) {
    return json({ ok: false, error: "Le texte doit contenir entre 1 et 5 000 caractères." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `UPDATE sociality_posts
            SET content = $1
          WHERE id = $2 AND author_id = $3 AND status = 'published'
          RETURNING id, author_id, content, post_type, visibility, status, created_at`,
        [content, id, user.id],
      );
      if (!result.rows.length) return json({ ok: false, error: "Publication introuvable ou modification non autorisée." }, 404);
      return json({ ok: true, post: result.rows[0] });
    });
  } catch (error) {
    console.error("SOCIALITY_POST_UPDATE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Modification impossible." }, 503);
  }
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  if (!id || String(id).length > 128) return json({ ok: false, error: "Publication invalide." }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      // Soft-delete keeps the original record and its relationships for audit/recovery.
      const result = await client.query(
        `UPDATE sociality_posts
            SET status = 'deleted'
          WHERE id = $1 AND author_id = $2 AND status = 'published'
          RETURNING id`,
        [id, user.id],
      );
      if (!result.rows.length) return json({ ok: false, error: "Publication introuvable ou suppression non autorisée." }, 404);
      return json({ ok: true, deleted: true, id: result.rows[0].id });
    });
  } catch (error) {
    console.error("SOCIALITY_POST_DELETE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Suppression impossible." }, 503);
  }
}
