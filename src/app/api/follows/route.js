import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const [following, followers] = await Promise.all([
        client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f
             JOIN sociality_users u ON u.id = f.following_id
            WHERE f.follower_id = $1 AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [user.id],
        ),
        client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f
             JOIN sociality_users u ON u.id = f.follower_id
            WHERE f.following_id = $1 AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [user.id],
        ),
      ]);
      return json({ ok: true, following: following.rows, followers: followers.rows });
    });
  } catch (error) {
    console.error("SOCIALITY_FOLLOWS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Relations indisponibles." }, 503);
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Demande invalide." }, 400);
  }

  const username = String(body?.username || "").trim().toLowerCase().replace(/^@/, "");
  const action = body?.action === "unfollow" ? "unfollow" : "follow";
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) {
    return json({ ok: false, error: "Pseudo invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const targetResult = await client.query(
        "SELECT id FROM sociality_users WHERE LOWER(username) = $1 AND status = 'active' LIMIT 1",
        [username],
      );
      if (!targetResult.rows.length) return json({ ok: false, error: "Utilisateur introuvable." }, 404);
      const targetId = targetResult.rows[0].id;
      if (String(targetId) === String(user.id)) {
        return json({ ok: false, error: "Tu ne peux pas te suivre toi-même." }, 400);
      }

      await client.query("BEGIN");
      try {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
          [`sociality:follow:${user.id}`, `sociality:target:${targetId}`],
        );
        const existing = await client.query(
          `SELECT 1 FROM sociality_follows
            WHERE follower_id = $1 AND following_id = $2
            LIMIT 1`,
          [user.id, targetId],
        );

        if (action === "unfollow") {
          await client.query(
            "DELETE FROM sociality_follows WHERE follower_id = $1 AND following_id = $2",
            [user.id, targetId],
          );
          await client.query("COMMIT");
          return json({ ok: true, following: false });
        }

        if (!existing.rows.length) {
          await client.query(
            `INSERT INTO sociality_follows (follower_id, following_id)
             VALUES ($1, $2)`,
            [user.id, targetId],
          );
        }
        await client.query("COMMIT");
        return json({ ok: true, following: true, created: !existing.rows.length });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_FOLLOW_MUTATION_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Abonnement impossible." }, 503);
  }
}
