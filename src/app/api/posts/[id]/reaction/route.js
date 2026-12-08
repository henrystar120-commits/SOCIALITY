import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../../lib/server/sociality-storage.js";
import { createSocialityNotification } from "../../../../../lib/server/notifications.js";
import { canonicalSocialityPostId } from "../../../../../lib/server/sociality-post-ids.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_REACTIONS = new Set(["like", "love", "haha", "wow", "sad", "angry"]);

export async function POST(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  const { id: rawId } = await context.params;
  const id = canonicalSocialityPostId(rawId);
  if (!id || String(id).length > 128) {
    return json({ ok: false, error: "Publication invalide." }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Réaction invalide." }, 400);
  }
  const reaction = String(body?.reaction || "like");
  if (!ALLOWED_REACTIONS.has(reaction)) {
    return json({ ok: false, error: "Réaction invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const post = await client.query(
        `SELECT p.id,p.author_id FROM public.sociality_posts p
          WHERE p.id::text=$1 AND p.status='published' AND p.deleted_at IS NULL
            AND (p.author_id::text=$2 OR p.visibility='public'
              OR (p.visibility='followers' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
          LIMIT 1`,
        [id, String(user.id)],
      );
      if (!post.rows.length) {
        return json({ ok: false, error: "Publication introuvable." }, 404);
      }

      // Serialize one user's reaction on one post. This avoids request-time DDL
      // and remains safe across separate Vercel instances.
      await client.query("BEGIN");
      try {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
          [`sociality:reaction:${id}`, `sociality:user:${user.id}`],
        );
        const existing = await client.query(
          `SELECT reaction FROM sociality_reactions
            WHERE post_id = $1 AND user_id = $2
            ORDER BY created_at DESC NULLS LAST`,
          [id, user.id],
        );
        const allSame = existing.rows.length > 0 && existing.rows.every((row) => row.reaction === reaction);

        if (existing.rows.length) {
          // Collapse any legacy duplicate rows while applying the requested
          // state. Count delta also repairs the visible count when duplicates existed.
          await client.query(
            "DELETE FROM sociality_reactions WHERE post_id = $1 AND user_id = $2",
            [id, user.id],
          );
        }

        if (allSame) {
          await client.query("COMMIT");
          return json({
            ok: true,
            active: false,
            reaction: null,
            countDelta: -existing.rows.length,
            countChanged: true,
          });
        }

        await client.query(
          `INSERT INTO sociality_reactions (post_id, user_id, reaction)
           VALUES ($1, $2, $3)`,
          [id, user.id, reaction],
        );
        if (!existing.rows.length) {
          await createSocialityNotification(client, {
            recipientId: String(post.rows[0].author_id), actorId: String(user.id), type: "reaction",
            targetType: "post", targetId: String(id), dedupeKey: `reaction:${String(user.id)}:${String(id)}:${Date.now()}`,
          });
        }
        await client.query("COMMIT");
        return json({
          ok: true,
          active: true,
          reaction,
          countDelta: 1 - existing.rows.length,
          countChanged: existing.rows.length !== 1,
        });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_REACTION_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Réaction impossible." }, 503);
  }
}
