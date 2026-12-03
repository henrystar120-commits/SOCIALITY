import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { isUuid } from "../../../../../lib/server/sociality-storage.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request, context) {
  try {
    const { id } = await context.params;
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const member = await client.query(
        "SELECT 1 FROM sociality_conversation_members WHERE conversation_id=$1 AND user_id=$2",
        [id, user.id],
      );
      if (!member.rows.length) return json({ ok: false, error: "Accès refusé." }, 403);

      const result = await client.query(
        `SELECT m.id,m.conversation_id,m.sender_id,m.content,m.media_id,m.created_at,
                a.content_type AS media_type, a.original_name AS media_name
           FROM sociality_messages m
           LEFT JOIN sociality_media_assets a ON a.id=m.media_id AND a.status='ready'
          WHERE m.conversation_id=$1
          ORDER BY m.created_at DESC LIMIT 100`,
        [id],
      );
      return json({
        ok: true,
        messages: result.rows.reverse().map((message) => ({
          ...message,
          media_url: message.media_id && message.media_type ? `/api/media/${message.media_id}` : "",
        })),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_MESSAGES_READ_FAILED", error?.code || error?.message || "UNKNOWN");
    return json({ ok: false, error: "Messages indisponibles." }, 503);
  }
}

export async function POST(request, context) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Message invalide." }, 400);
  }

  const content = String(body?.content || "").trim();
  const mediaId = body?.mediaId ? String(body.mediaId) : null;
  if ((!content && !mediaId) || content.length > 4000 || (mediaId && !isUuid(mediaId))) {
    return json({ ok: false, error: "Message invalide." }, 400);
  }

  try {
    const { id } = await context.params;
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const member = await client.query(
        "SELECT 1 FROM sociality_conversation_members WHERE conversation_id=$1 AND user_id=$2",
        [id, user.id],
      );
      if (!member.rows.length) return json({ ok: false, error: "Accès refusé." }, 403);

      if (mediaId) {
        const asset = await client.query(
          `SELECT 1 FROM sociality_media_assets
            WHERE id=$1::text AND owner_id=$2::text AND status='ready' AND kind IN ('message','asset')`,
          [mediaId, String(user.id)],
        );
        if (!asset.rows.length) return json({ ok: false, error: "La pièce jointe n'est pas disponible." }, 403);
      }

      const result = await client.query(
        `INSERT INTO sociality_messages(id,conversation_id,sender_id,content,media_id)
         VALUES($1,$2,$3,$4,$5::text)
         RETURNING id,conversation_id,sender_id,content,media_id,created_at`,
        [randomUUID(), id, user.id, content, mediaId],
      );
      return json({
        ok: true,
        message: {
          ...result.rows[0],
          media_url: mediaId ? `/api/media/${mediaId}` : "",
        },
      }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_MESSAGE_CREATE_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 250),
    });
    return json({ ok: false, error: "Envoi impossible." }, 503);
  }
}
