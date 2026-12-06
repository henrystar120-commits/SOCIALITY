import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../lib/server/sociality-storage.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { inspectSocialitySchema, schemaUnavailable, SOCIALITY_FOLLOW_SCHEMA } from "../../../lib/server/sociality-core-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "les demandes d'abonnement");
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT r.id,r.requester_id,r.created_at,
                u.username,u.display_name,u.avatar_url,u.bio,u.account_type
           FROM public.sociality_follow_requests r
           JOIN public.sociality_users u ON u.id::text=r.requester_id::text
          WHERE r.recipient_id::text=$1::text AND r.status='pending' AND u.status='active'
          ORDER BY r.created_at DESC LIMIT 100`,
        [String(user.id)],
      );
      const privacyById = await getProfilePrivacyContexts(client, user.id, result.rows.map((row) => row.requester_id));
      return json({ ok: true, requests: result.rows.map((row) => {
        const privacy = privacyById.get(String(row.requester_id));
        const safeUser = privacy
          ? redactProfilePerson({ id: row.requester_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url, bio: row.bio }, privacy)
          : { id: row.requester_id, username: "membre_prive", display_name: "Membre privé", avatar_url: "", bio: "" };
        return { id: row.id, createdAt: row.created_at, user: { id: row.requester_id, username: safeUser.username, displayName: safeUser.display_name || safeUser.username, avatarUrl: safeUser.avatar_url || "", bio: safeUser.bio || "", accountType: row.account_type || "personal" } };
      }) });
    });
  } catch (error) {
    console.error("SOCIALITY_FOLLOW_REQUESTS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Demandes d'abonnement indisponibles." }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Demande invalide." }, 400); }
  const requestId = String(body?.requestId || "").trim();
  const action = String(body?.action || "").trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) || !["accept", "reject"].includes(action)) {
    return json({ ok: false, error: "Action de demande invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "le traitement des demandes d'abonnement");
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      try {
        const result = await client.query(
          `SELECT id,requester_id,recipient_id,status FROM public.sociality_follow_requests
            WHERE id=$1::uuid AND recipient_id::text=$2::text AND status='pending' FOR UPDATE`,
          [requestId, String(user.id)],
        );
        const followRequest = result.rows[0];
        if (!followRequest) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Demande introuvable ou déjà traitée." }, 404);
        }
        if (action === "accept") {
          // Serialize acceptance against a simultaneous follow action for the
          // same directed pair; this avoids relying on a possibly absent legacy
          // composite UNIQUE constraint in sociality_follows.
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
            [`sociality:follow:${followRequest.requester_id}`, `sociality:target:${user.id}`],
          );
          const block = await client.query(
            `SELECT 1 FROM public.sociality_user_blocks
              WHERE (user_id::text=$1 AND blocked_user_id::text=$2)
                 OR (user_id::text=$2 AND blocked_user_id::text=$1) LIMIT 1`,
            [String(followRequest.requester_id), String(user.id)],
          );
          if (block.rows.length) {
            await client.query("ROLLBACK");
            return json({ ok: false, error: "Cette demande ne peut pas être acceptée en raison d'une restriction de sécurité." }, 403);
          }
          const alreadyFollowing = await client.query(
            `SELECT 1 FROM public.sociality_follows
              WHERE follower_id::text=$1::text AND following_id::text=$2::text
              LIMIT 1`,
            [String(followRequest.requester_id), String(user.id)],
          );
          if (!alreadyFollowing.rows.length) {
            await client.query(
              `INSERT INTO public.sociality_follows(follower_id,following_id)
               VALUES($1,$2)`,
              [String(followRequest.requester_id), String(user.id)],
            );
          }
        }
        await client.query(
          `UPDATE public.sociality_follow_requests SET status=$2,updated_at=NOW(),responded_at=NOW() WHERE id=$1::uuid`,
          [requestId, action === "accept" ? "accepted" : "rejected"],
        );
        await client.query("COMMIT");
        return json({ ok: true, status: action === "accept" ? "accepted" : "rejected", requesterId: String(followRequest.requester_id) });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_FOLLOW_REQUEST_ACTION_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Impossible de traiter cette demande." }, 503);
  }
}
