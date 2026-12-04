import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let postId = "";
  try { postId = String((await request.json())?.postId || "").trim(); }
  catch { return json({ ok: false, error: "Données invalides." }, 400); }
  if (!postId || postId.length > 128) return json({ ok: false, error: "Publication invalide." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise pour personnaliser Discover." }, 401);
      const post = await client.query("SELECT id FROM sociality_posts WHERE id::text=$1 AND status='published' AND deleted_at IS NULL AND visibility='public'", [postId]);
      if (!post.rows.length) return json({ ok: false, error: "Publication publique introuvable." }, 404);
      await client.query(
        `INSERT INTO sociality_discover_hidden_posts (user_id,post_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [String(user.id), postId],
      );
      return json({ ok: true, hidden: true, postId });
    });
  } catch (error) {
    console.error("SOCIALITY_DISCOVER_HIDE_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703" ? "Exécute la migration consolidée V35 dans Neon." : "Masquage impossible." }, 503);
  }
}

export async function DELETE(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let postId = "";
  try { postId = String((await request.json().catch(() => ({})))?.postId || "").trim(); }
  catch { postId = ""; }
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      if (postId) await client.query("DELETE FROM sociality_discover_hidden_posts WHERE user_id=$1 AND post_id=$2", [String(user.id), postId]);
      else await client.query("DELETE FROM sociality_discover_hidden_posts WHERE user_id=$1", [String(user.id)]);
      return json({ ok: true, cleared: postId ? 1 : true });
    });
  } catch (error) {
    console.error("SOCIALITY_DISCOVER_UNHIDE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Réinitialisation Discover impossible." }, 503);
  }
}
