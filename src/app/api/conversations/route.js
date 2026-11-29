import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT co.id, co.conversation_type, co.created_at,
                (SELECT json_agg(json_build_object(
                  'id', other_user.id,
                  'username', other_user.username,
                  'displayName', other_user.display_name,
                  'avatarUrl', other_user.avatar_url
                ) ORDER BY other_user.username)
                 FROM sociality_conversation_members member
                 JOIN sociality_users other_user ON other_user.id = member.user_id
                WHERE member.conversation_id = co.id
                  AND member.user_id <> $1) AS participants,
                (SELECT json_build_object(
                  'id', message.id,
                  'content', message.content,
                  'senderId', message.sender_id,
                  'createdAt', message.created_at
                )
                 FROM sociality_messages message
                WHERE message.conversation_id = co.id
                ORDER BY message.created_at DESC
                LIMIT 1) AS last_message
           FROM sociality_conversations co
           JOIN sociality_conversation_members mine
             ON mine.conversation_id = co.id
          WHERE mine.user_id = $1
          ORDER BY co.created_at DESC
          LIMIT 100`,
        [user.id],
      );
      return json({ ok: true, conversations: result.rows });
    });
  } catch (error) {
    console.error("SOCIALITY_CONVERSATIONS_GET_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Conversations indisponibles." }, 503);
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Demande de conversation invalide." }, 400);
  }
  const username = String(body?.username || "").trim().toLowerCase().replace(/^@/, "");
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
      const otherUserId = targetResult.rows[0].id;
      if (String(otherUserId) === String(user.id)) {
        return json({ ok: false, error: "Conversation impossible." }, 400);
      }

      const pair = [String(user.id), String(otherUserId)].sort();
      await client.query("BEGIN");
      try {
        // Make direct-conversation creation idempotent across server instances.
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
          [`sociality:direct-chat:${pair[0]}`, `sociality:direct-chat:${pair[1]}`],
        );
        const existing = await client.query(
          `SELECT a.conversation_id AS id
             FROM sociality_conversation_members a
             JOIN sociality_conversation_members b
               ON b.conversation_id = a.conversation_id
             JOIN sociality_conversations co
               ON co.id = a.conversation_id
            WHERE a.user_id = $1
              AND b.user_id = $2
              AND co.conversation_type = 'direct'
            LIMIT 1`,
          [user.id, otherUserId],
        );
        if (existing.rows.length) {
          await client.query("COMMIT");
          return json({ ok: true, conversationId: existing.rows[0].id, existing: true });
        }

        const conversationId = randomUUID();
        await client.query(
          "INSERT INTO sociality_conversations (id, conversation_type) VALUES ($1, 'direct')",
          [conversationId],
        );
        await client.query(
          `INSERT INTO sociality_conversation_members (conversation_id, user_id)
           VALUES ($1, $2), ($1, $3)`,
          [conversationId, user.id, otherUserId],
        );
        await client.query("COMMIT");
        return json({ ok: true, conversationId, existing: false }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_CONVERSATION_CREATE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Création de conversation impossible." }, 503);
  }
}
