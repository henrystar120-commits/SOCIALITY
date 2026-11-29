import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getConversationId(context) {
  const params = await context.params;
  return String(params?.id || "").trim();
}

async function requireConversationMember(client, conversationId, userId) {
  const result = await client.query(
    `SELECT 1
       FROM sociality_conversation_members
      WHERE conversation_id = $1 AND user_id = $2
      LIMIT 1`,
    [conversationId, userId],
  );
  return result.rows.length > 0;
}

export async function GET(request, context) {
  const conversationId = await getConversationId(context);
  if (!conversationId || conversationId.length > 80) {
    return json({ ok: false, error: "Conversation invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const isMember = await requireConversationMember(client, conversationId, user.id);
      // Return the same status for unknown and non-member conversations to avoid enumeration.
      if (!isMember) return json({ ok: false, error: "Conversation introuvable." }, 404);

      const result = await client.query(
        `SELECT * FROM (
           SELECT message.id, message.conversation_id, message.sender_id,
                  message.content, message.created_at,
                  sender.username AS sender_username,
                  sender.display_name AS sender_display_name,
                  sender.avatar_url AS sender_avatar_url
             FROM sociality_messages message
             JOIN sociality_users sender ON sender.id = message.sender_id
            WHERE message.conversation_id = $1
            ORDER BY message.created_at DESC, message.id DESC
            LIMIT 101
         ) recent
         ORDER BY recent.created_at ASC, recent.id ASC`,
        [conversationId],
      );
      const hasMore = result.rows.length > 100;
      const messages = hasMore ? result.rows.slice(-100) : result.rows;
      return json({ ok: true, messages, hasMore });
    });
  } catch (error) {
    console.error("SOCIALITY_MESSAGES_GET_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Messages indisponibles." }, 503);
  }
}

export async function POST(request, context) {
  const conversationId = await getConversationId(context);
  if (!conversationId || conversationId.length > 80) {
    return json({ ok: false, error: "Conversation invalide." }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Message invalide." }, 400);
  }
  const content = String(body?.content || "").replace(/\r\n/g, "\n").trim();
  if (!content || content.length > 5000) {
    return json({ ok: false, error: "Le message doit contenir entre 1 et 5 000 caractères." }, 400);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const isMember = await requireConversationMember(client, conversationId, user.id);
      if (!isMember) return json({ ok: false, error: "Conversation introuvable." }, 404);

      const result = await client.query(
        `INSERT INTO sociality_messages (id, conversation_id, sender_id, content)
         VALUES ($1, $2, $3, $4)
         RETURNING id, conversation_id, sender_id, content, created_at`,
        [randomUUID(), conversationId, user.id, content],
      );
      return json({ ok: true, message: result.rows[0] }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_MESSAGE_CREATE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Le message n'a pas pu être envoyé." }, 503);
  }
}
