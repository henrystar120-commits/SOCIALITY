import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { sameOriginRequest } from "../../../lib/server/sociality-storage.js";
import { SOCIALITY_FOLLOW_SCHEMA, inspectSocialitySchema, schemaUnavailable } from "../../../lib/server/sociality-core-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "les abonnements");
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const [following, followers, pendingRequests] = await Promise.all([
        client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f
             JOIN sociality_users u ON u.id::text = f.following_id::text
            WHERE f.follower_id::text = $1::text AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [user.id],
        ),
        client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f
             JOIN sociality_users u ON u.id::text = f.follower_id::text
            WHERE f.following_id::text = $1::text AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [user.id],
        ),
        client.query(
          `SELECT r.id,u.id AS user_id,u.username,u.display_name,u.avatar_url,u.bio
             FROM public.sociality_follow_requests r
             JOIN public.sociality_users u ON u.id::text=r.recipient_id
            WHERE r.requester_id=$1 AND r.status='pending' AND u.status='active'
            ORDER BY r.created_at DESC LIMIT 500`,
          [String(user.id)],
        ),
      ]);
      const relationIds = [...following.rows, ...followers.rows, ...pendingRequests.rows.map((row) => ({ id: row.user_id }))].map((person) => person.id);
      const privacyById = await getProfilePrivacyContexts(client, user.id, relationIds);
      const sanitize = (person) => {
        const privacy = privacyById.get(String(person.id));
        if (!privacy) return { id: String(person.id), username: "membre_prive", display_name: "Membre privé", avatar_url: "", bio: "" };
        return redactProfilePerson(person, privacy);
      };
      const sanitizePending = (person) => {
        const privacy = privacyById.get(String(person.user_id));
        if (!privacy) return { id: String(person.user_id), username: 'membre_prive', display_name: 'Membre privé', avatar_url: '', bio: '' };
        return redactProfilePerson({ id: person.user_id, username: person.username, display_name: person.display_name, avatar_url: person.avatar_url, bio: person.bio }, privacy);
      };
      return json({ ok: true, following: following.rows.map(sanitize), followers: followers.rows.map(sanitize), pendingRequests: pendingRequests.rows.map(sanitizePending) });
    });
  } catch (error) {
    console.error("SOCIALITY_FOLLOWS_GET_FAILED", { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null });
    return json({ ok: false, error: "Relations indisponibles.", code: "SOCIALITY_FOLLOW_READ_FAILED", diagnostic: { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null } }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Demande invalide." }, 400);
  }

  const username = String(body?.username || "").trim().toLowerCase().replace(/^@/, "");
  const action = body?.action === "unfollow" ? "unfollow" : body?.action === "follow" || !body?.action ? "follow" : "invalid";
  if (action === "invalid") return json({ ok: false, error: "Action d'abonnement invalide." }, 400);
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) {
    return json({ ok: false, error: "Pseudo invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "les abonnements");
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const targetResult = await client.query(
        `SELECT id, COALESCE((to_jsonb(u)->>'is_private')::boolean,FALSE) AS is_private
           FROM public.sociality_users u
          WHERE LOWER(COALESCE(to_jsonb(u)->>'username','')) = $1
            AND COALESCE(to_jsonb(u)->>'status','active') = 'active'
          LIMIT 1`,
        [username],
      );
      if (!targetResult.rows.length) return json({ ok: false, error: "Utilisateur introuvable." }, 404);
      const targetId = targetResult.rows[0].id;
      if (String(targetId) === String(user.id)) {
        return json({ ok: false, error: "Tu ne peux pas te suivre toi-même." }, 400);
      }

      const block = await client.query(
        `SELECT 1 FROM public.sociality_user_blocks
          WHERE (user_id::text=$1 AND blocked_user_id::text=$2)
             OR (user_id::text=$2 AND blocked_user_id::text=$1) LIMIT 1`,
        [String(user.id), String(targetId)],
      );
      if (block.rows.length) return json({ ok: false, error: "Cette relation n'est pas disponible." }, 403);

      await client.query("BEGIN");
      try {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
          [`sociality:follow:${user.id}`, `sociality:target:${targetId}`],
        );
        const existing = await client.query(
          `SELECT 1 FROM sociality_follows
            WHERE follower_id::text = $1::text AND following_id::text = $2::text
            LIMIT 1`,
          [user.id, targetId],
        );

        if (action === "unfollow") {
          await client.query(
            "DELETE FROM sociality_follows WHERE follower_id::text = $1::text AND following_id::text = $2::text",
            [String(user.id), String(targetId)],
          );
          await client.query(
            `UPDATE public.sociality_follow_requests SET status='cancelled',updated_at=NOW(),responded_at=NOW()
              WHERE requester_id=$1 AND recipient_id=$2 AND status='pending'`,
            [String(user.id), String(targetId)],
          );
          await client.query("COMMIT");
          return json({ ok: true, following: false, pending: false });
        }

        if (!existing.rows.length && targetResult.rows[0].is_private === true) {
          const requestId = (await import("node:crypto")).randomUUID();
          // Do not depend on a historical UNIQUE(requester_id,recipient_id)
          // constraint: V79-created installations may have the table without
          // that constraint. The pair advisory lock above serializes this upsert.
          const priorRequest = await client.query(
            `SELECT id FROM public.sociality_follow_requests
              WHERE requester_id=$1 AND recipient_id=$2
              ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
            [String(user.id), String(targetId)],
          );
          let requestedId = requestId;
          let created = true;
          if (priorRequest.rows[0]?.id) {
            const updated = await client.query(
              `UPDATE public.sociality_follow_requests
                  SET status='pending',updated_at=NOW(),responded_at=NULL
                WHERE id=$1 RETURNING id`,
              [priorRequest.rows[0].id],
            );
            requestedId = updated.rows[0]?.id || priorRequest.rows[0].id;
            created = false;
          } else {
            const inserted = await client.query(
              `INSERT INTO public.sociality_follow_requests(id,requester_id,recipient_id,status)
               VALUES($1,$2,$3,'pending') RETURNING id`,
              [requestId, String(user.id), String(targetId)],
            );
            requestedId = inserted.rows[0]?.id || requestId;
          }
          await client.query("COMMIT");
          return json({ ok: true, following: false, pending: true, requestId: requestedId, created });
        }

        if (!existing.rows.length) {
          await client.query(
            `INSERT INTO sociality_follows (follower_id, following_id)
             VALUES ($1, $2)
             ON CONFLICT DO NOTHING`,
            [user.id, targetId],
          );
        }
        await client.query("COMMIT");
        return json({ ok: true, following: true, pending: false, created: !existing.rows.length });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_FOLLOW_MUTATION_FAILED", { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null });
    return json({ ok: false, error: "Abonnement impossible.", code: "SOCIALITY_FOLLOW_WRITE_FAILED", diagnostic: { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null } }, 503);
  }
}
