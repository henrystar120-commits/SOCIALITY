import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function PATCH(request, context) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  let title = "";
  try { title = String((await request.json())?.title || "").trim().slice(0, 48); }
  catch { return json({ ok: false, error: "Données invalides." }, 400); }
  if (!title) return json({ ok: false, error: "Le titre est obligatoire." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `UPDATE sociality_story_highlights SET title=$1,updated_at=NOW()
          WHERE id=$2 AND owner_id=$3 RETURNING id,title,story_id,created_at`,
        [title, String(id), String(user.id)],
      );
      if (!result.rows.length) return json({ ok: false, error: "Story à la une introuvable." }, 404);
      return json({ ok: true, highlight: result.rows[0] });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_HIGHLIGHTS_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Modification impossible." }, 503);
  }
}

export async function DELETE(request, context) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query("DELETE FROM sociality_story_highlights WHERE id=$1 AND owner_id=$2 RETURNING id", [String(id), String(user.id)]);
      if (!result.rows.length) return json({ ok: false, error: "Story à la une introuvable." }, 404);
      return json({ ok: true, deleted: true });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_HIGHLIGHTS_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression impossible." }, 503);
  }
}
