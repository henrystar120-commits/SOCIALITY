import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query("SELECT friend_id FROM sociality_close_friends WHERE owner_id=$1 ORDER BY created_at DESC", [String(user.id)]);
      return json({ ok: true, friends: result.rows.map((row) => String(row.friend_id)) });
    });
  } catch (error) {
    console.error("SOCIALITY_CLOSE_FRIENDS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Liste des amis proches indisponible." }, 503);
  }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Données invalides." }, 400); }
  const friendId = String(body?.userId || "").trim();
  const enabled = body?.enabled === true;
  if (!friendId || friendId.length > 128) return json({ ok: false, error: "Compte cible invalide." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      if (String(user.id) === friendId) return json({ ok: false, error: "Tu ne peux pas t'ajouter toi-même." }, 400);
      const target = await client.query("SELECT id FROM sociality_users WHERE id::text=$1 AND status='active' LIMIT 1", [friendId]);
      if (!target.rows.length) return json({ ok: false, error: "Compte introuvable." }, 404);
      if (enabled) {
        await client.query("INSERT INTO sociality_close_friends(owner_id,friend_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [String(user.id), friendId]);
      } else {
        await client.query("DELETE FROM sociality_close_friends WHERE owner_id=$1 AND friend_id=$2", [String(user.id), friendId]);
      }
      return json({ ok: true, userId: friendId, enabled });
    });
  } catch (error) {
    console.error("SOCIALITY_CLOSE_FRIENDS_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Mise à jour des amis proches impossible." }, 503);
  }
}
