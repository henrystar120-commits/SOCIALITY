import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../lib/server/sociality-storage.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { SOCIALITY_MESSAGE_SCHEMA, inspectSocialitySchema, schemaUnavailable } from "../../../lib/server/sociality-core-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USERNAME_RE = /^[a-z0-9_.]{3,24}$/;
const cleanIds = (value, currentUserId) => {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((id) => String(id || "").trim()).filter(Boolean))]
    .filter((id) => id !== String(currentUserId))
    .slice(0, 49);
};

export async function GET(request) {
  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "schema-inspection";
      const schema = await inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA);
      if (!schema.ready) {
        console.error("SOCIALITY_CONVERSATIONS_SCHEMA_INCOMPLETE", {
          missingRelations: schema.missingRelations,
          missingColumns: schema.missingColumns,
        });
        return schemaUnavailable(json, schema, "la messagerie");
      }
      stage = "session-resolution";
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      stage = "conversation-query";
      stage = "conversation-query";
      const result = await client.query(
        `SELECT co.id, co.conversation_type, co.created_at,
                co.name, co.description, co.visibility, co.created_by,
                (SELECT COALESCE(json_agg(json_build_object(
                  'id', other_user.id,
                  'username', other_user.username,
                  'displayName', other_user.display_name,
                  'avatarUrl', other_user.avatar_url
                ) ORDER BY LOWER(other_user.username)), '[]'::json)
                 FROM sociality_conversation_members member
                 JOIN sociality_users other_user ON other_user.id::text = member.user_id::text
                WHERE member.conversation_id::text = co.id::text
                  AND member.user_id::text <> $1::text) AS participants,
                (SELECT COALESCE(json_agg(json_build_object(
                  'id', member_user.id,
                  'username', member_user.username,
                  'displayName', member_user.display_name,
                  'avatarUrl', member_user.avatar_url
                ) ORDER BY LOWER(member_user.username)), '[]'::json)
                 FROM sociality_conversation_members member
                 JOIN sociality_users member_user ON member_user.id::text = member.user_id::text
                WHERE member.conversation_id::text = co.id::text) AS members,
                (SELECT json_build_object(
                  'id', message.id,
                  'content', message.content,
                  'senderId', message.sender_id,
                  'createdAt', message.created_at
                )
                 FROM sociality_messages message
                WHERE message.conversation_id::text = co.id::text
                ORDER BY message.created_at DESC, message.id DESC
                LIMIT 1) AS last_message
           FROM sociality_conversations co
           JOIN sociality_conversation_members mine
             ON mine.conversation_id::text = co.id::text
          WHERE mine.user_id::text = $1::text
            AND NOT EXISTS (
              SELECT 1 FROM public.sociality_message_requests pending_request
               WHERE pending_request.conversation_id::text=co.id::text
                 AND pending_request.recipient_id::text=$1::text
                 AND pending_request.status='pending'
            )
          ORDER BY co.created_at DESC
          LIMIT 100`,
        [user.id],
      );
      const people = result.rows.flatMap((row) => [
        ...(Array.isArray(row.participants) ? row.participants : []),
        ...(Array.isArray(row.members) ? row.members : []),
      ]);
      stage = "participant-privacy";
      stage = "participant-privacy";
      const privacyByPerson = await getProfilePrivacyContexts(client, user.id, people.map((person) => person.id));
      const sanitize = (person) => {
        const privacy = privacyByPerson.get(String(person.id));
        if (!privacy) return { ...person, username: "membre_prive", displayName: "membre_prive", avatarUrl: "" };
        const safe = redactProfilePerson({ id: person.id, username: person.username, display_name: person.displayName, avatar_url: person.avatarUrl }, privacy);
        return { id: String(person.id), username: safe.username, displayName: safe.display_name, avatarUrl: safe.avatar_url };
      };
      const conversations = result.rows.map((row) => ({
        ...row,
        participants: (Array.isArray(row.participants) ? row.participants : []).map(sanitize),
        members: (Array.isArray(row.members) ? row.members : []).map(sanitize),
      }));
      return json({ ok: true, conversations });
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    console.error("SOCIALITY_CONVERSATIONS_GET_FAILED", {
      stage,
      code,
      relation: error?.table || null,
      column: error?.column || null,
      constraint: error?.constraint || null,
      message: String(error?.message || error).slice(0, 240),
    });
    return json({
      ok: false,
      error: "Conversations indisponibles.",
      code: "SOCIALITY_CONVERSATIONS_READ_FAILED",
      diagnostic: { stage, code },
    }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Demande de conversation invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA);
      if (!schema.ready) {
        console.error("SOCIALITY_CONVERSATION_CREATE_SCHEMA_INCOMPLETE", schema);
        return schemaUnavailable(json, schema, "la messagerie");
      }
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      if (body?.type === "group") {
        const name = String(body?.name || "").trim().replace(/\s+/g, " ");
        const description = String(body?.description || "").trim();
        const requestedIds = cleanIds(body?.participantUserIds, user.id);
        const visibility = body?.visibility === "invite" ? "invite" : "private";
        if (name.length < 2 || name.length > 40) {
          return json({ ok: false, error: "Le nom du groupe doit contenir entre 2 et 40 caractères." }, 400);
        }
        if (description.length > 140) {
          return json({ ok: false, error: "La description du groupe est trop longue." }, 400);
        }
        if (requestedIds.length < 1) {
          return json({ ok: false, error: "Ajoute au moins une personne au groupe." }, 400);
        }

        const targetResult = await client.query(
          `SELECT id FROM sociality_users
            WHERE id::text = ANY($1::text[]) AND status = 'active'`,
          [requestedIds],
        );
        if (targetResult.rows.length !== requestedIds.length) {
          return json({ ok: false, error: "Un ou plusieurs participants sont introuvables ou indisponibles." }, 404);
        }

        const memberIds = [user.id, ...targetResult.rows.map((row) => row.id)];
        const conversationId = randomUUID();
        await client.query("BEGIN");
        try {
          await client.query(
            `INSERT INTO sociality_conversations
               (id, conversation_type, name, description, visibility, created_by)
             VALUES ($1, 'group', $2, $3, $4, $5)`,
            [conversationId, name, description || null, visibility, String(user.id)],
          );
          const values = [conversationId, ...memberIds];
          const tuples = memberIds.map((_, index) => `($1, $${index + 2})`).join(", ");
          await client.query(
            `INSERT INTO sociality_conversation_members (conversation_id, user_id)
             VALUES ${tuples}`,
            values,
          );
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          throw error;
        }
        return json({ ok: true, conversationId, conversationType: "group", memberCount: memberIds.length }, 201);
      }

      const username = String(body?.username || "").trim().toLowerCase().replace(/^@/, "");
      if (!USERNAME_RE.test(username)) {
        return json({ ok: false, error: "Pseudo invalide." }, 400);
      }
      const targetResult = await client.query(
        "SELECT id FROM sociality_users WHERE LOWER(username) = $1 AND status = 'active' LIMIT 1",
        [username],
      );
      if (!targetResult.rows.length) return json({ ok: false, error: "Utilisateur introuvable." }, 404);
      const otherUserId = targetResult.rows[0].id;
      if (String(otherUserId) === String(user.id)) {
        return json({ ok: false, error: "Conversation impossible." }, 400);
      }

      const block = await client.query(
        `SELECT 1 FROM public.sociality_user_blocks
          WHERE (user_id::text=$1 AND blocked_user_id::text=$2)
             OR (user_id::text=$2 AND blocked_user_id::text=$1) LIMIT 1`,
        [String(user.id), String(otherUserId)],
      );
      if (block.rows.length) return json({ ok: false, error: 'Cette conversation n’est pas disponible.' }, 403);

      const pair = [String(user.id), String(otherUserId)].sort();
      await client.query("BEGIN");
      try {
        // A pair-wide transaction lock prevents duplicate direct threads and request records.
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
          [`sociality:direct-chat:${pair[0]}`, `sociality:direct-chat:${pair[1]}`],
        );
        const [existing, follows, preference] = await Promise.all([
          client.query(
            `SELECT a.conversation_id AS id
               FROM sociality_conversation_members a
               JOIN sociality_conversation_members b ON b.conversation_id::text=a.conversation_id::text
               JOIN sociality_conversations co ON co.id::text=a.conversation_id::text
              WHERE a.user_id::text=$1::text AND b.user_id::text=$2::text AND co.conversation_type='direct'
              LIMIT 1`, [user.id, otherUserId]),
          client.query(
            `SELECT
              EXISTS(SELECT 1 FROM sociality_follows WHERE follower_id::text=$1 AND following_id::text=$2) AS requester_follows,
              EXISTS(SELECT 1 FROM sociality_follows WHERE follower_id::text=$2 AND following_id::text=$1) AS recipient_follows`,
            [String(user.id), String(otherUserId)]),
          client.query('SELECT allow_from FROM public.sociality_user_messaging_preferences WHERE user_id=$1', [otherUserId]),
        ]);
        const relation = follows.rows[0] || {};
        const isMutual = relation.requester_follows === true && relation.recipient_follows === true;
        const allowFrom = preference.rows[0]?.allow_from || 'everyone';
        const canContact = allowFrom === 'everyone'
          || (allowFrom === 'followers' && relation.requester_follows === true)
          || (allowFrom === 'friends' && isMutual);
        if (!canContact) {
          await client.query('ROLLBACK');
          return json({ ok: false, error: 'Ce compte n’accepte pas les demandes de message depuis ton type de relation.' }, 403);
        }

        let conversationId = existing.rows[0]?.id || null;
        if (conversationId) {
          const requestRow = await client.query(
            `SELECT id,status,requester_id,recipient_id FROM public.sociality_message_requests
              WHERE conversation_id=$1 LIMIT 1 FOR UPDATE`, [conversationId]);
          const requestRecord = requestRow.rows[0];
          await client.query('COMMIT');
          return json({ ok: true, conversationId, existing: true,
            requestId: requestRecord?.id || null, requestStatus: requestRecord?.status || 'accepted',
            requiresRequest: requestRecord?.status === 'pending' });
        }

        conversationId = randomUUID();
        await client.query(
          "INSERT INTO sociality_conversations (id, conversation_type) VALUES ($1, 'direct')",
          [conversationId],
        );
        await client.query(
          `INSERT INTO sociality_conversation_members (conversation_id, user_id)
           VALUES ($1, $2), ($1, $3)`, [conversationId, user.id, otherUserId],
        );

        if (isMutual) {
          await client.query('COMMIT');
          return json({ ok: true, conversationId, existing: false, requiresRequest: false, requestStatus: 'accepted' }, 201);
        }

        const requestId = randomUUID();
        await client.query(
          `INSERT INTO public.sociality_message_requests(id,conversation_id,requester_id,recipient_id,status)
           VALUES($1,$2,$3,$4,'pending')`, [requestId, conversationId, user.id, otherUserId],
        );
        await client.query('COMMIT');
        return json({ ok: true, conversationId, requestId, existing: false, requiresRequest: true, requestStatus: 'pending' }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_CONVERSATION_CREATE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      relation: error?.table || null, column: error?.column || null,
    });
    return json({ ok: false, error: "Création de conversation impossible.", code: "SOCIALITY_CONVERSATION_CREATE_FAILED", diagnostic: { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null } }, 503);
  }
}
