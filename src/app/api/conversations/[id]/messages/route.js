import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { isUuid, sameOriginRequest } from "../../../../../lib/server/sociality-storage.js";
import { SOCIALITY_MESSAGE_SCHEMA, inspectSocialitySchema, schemaUnavailable } from "../../../../../lib/server/sociality-core-schema.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request, context) {
  try {
    const { id } = await context.params;
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA);
      if (!schema.ready) {
        console.error("SOCIALITY_MESSAGES_SCHEMA_INCOMPLETE", schema);
        return schemaUnavailable(json, schema, "la lecture des messages");
      }
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const member = await client.query(
        "SELECT 1 FROM sociality_conversation_members WHERE conversation_id::text=$1::text AND user_id::text=$2::text",
        [id, user.id],
      );
      if (!member.rows.length) return json({ ok: false, error: "Accès refusé." }, 403);

      const assets = await inspectSocialitySchema(client, {
        relations: ["sociality_media_assets"],
        columns: { sociality_media_assets: ["id", "content_type", "original_name", "status"] },
      });
      // Attachments are optional. A missing/older media-assets table must never
      // make ordinary text-message history unreadable.
      const result = assets.ready
        ? await client.query(
            `SELECT m.id,m.conversation_id,m.sender_id,m.content,m.media_id,m.created_at,
                    a.content_type AS media_type, a.original_name AS media_name
               FROM sociality_messages m
               LEFT JOIN public.sociality_media_assets a
                 ON a.id::text=m.media_id::text AND a.status='ready'
              WHERE m.conversation_id::text=$1::text
              ORDER BY m.created_at DESC LIMIT 100`, [id])
        : await client.query(
            `SELECT m.id,m.conversation_id,m.sender_id,m.content,m.media_id,m.created_at,
                    NULL::text AS media_type, NULL::text AS media_name
               FROM sociality_messages m
              WHERE m.conversation_id::text=$1::text
              ORDER BY m.created_at DESC LIMIT 100`, [id]);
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
    return json({ ok: false, error: "Messages indisponibles.", code: "SOCIALITY_MESSAGES_READ_FAILED", diagnostic: { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null } }, 503);
  }
}

export async function POST(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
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
      const schema = await inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA);
      if (!schema.ready) {
        console.error("SOCIALITY_MESSAGE_SEND_SCHEMA_INCOMPLETE", schema);
        return schemaUnavailable(json, schema, "l'envoi des messages");
      }
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      await client.query('BEGIN');
      try {
        const member = await client.query(
          "SELECT 1 FROM sociality_conversation_members WHERE conversation_id::text=$1::text AND user_id::text=$2::text FOR UPDATE",
          [id, user.id],
        );
        if (!member.rows.length) { await client.query('ROLLBACK'); return json({ ok: false, error: "Accès refusé." }, 403); }

        const block = await client.query(
          `SELECT 1 FROM public.sociality_user_blocks b
            JOIN public.sociality_conversation_members other
              ON other.conversation_id::text=$1::text AND other.user_id::text<>$2::text
           WHERE (b.user_id::text=$2::text AND b.blocked_user_id::text=other.user_id::text)
              OR (b.user_id::text=other.user_id::text AND b.blocked_user_id::text=$2::text)
           LIMIT 1`, [id, user.id]);
        if (block.rows.length) { await client.query('ROLLBACK'); return json({ ok: false, error: 'Envoi impossible vers ce compte.' }, 403); }

        const requestResult = await client.query(
          `SELECT id,requester_id,recipient_id,status
             FROM public.sociality_message_requests WHERE conversation_id::text=$1::text LIMIT 1 FOR UPDATE`, [id]);
        const messageRequest = requestResult.rows[0];
        if (messageRequest) {
          if (['refused','ignored','blocked'].includes(messageRequest.status)) {
            await client.query('ROLLBACK');
            return json({ ok: false, error: 'Cette demande de conversation est fermée.' }, 403);
          }
          if (messageRequest.status === 'pending' && String(user.id) === String(messageRequest.requester_id)) {
            const sent = await client.query(
              `SELECT COUNT(*)::int AS count FROM sociality_messages
                WHERE conversation_id::text=$1::text AND sender_id::text=$2::text`, [id, String(user.id)]);
            if (Number(sent.rows[0]?.count || 0) >= 3) {
              await client.query('ROLLBACK');
              return json({ ok: false, error: 'La demande initiale est limitée à trois messages. Attends une réponse du destinataire.' }, 429);
            }
          } else if (messageRequest.status === 'pending' && String(user.id) === String(messageRequest.recipient_id)) {
            await client.query(
              `UPDATE public.sociality_message_requests SET status='accepted',responded_at=NOW(),updated_at=NOW() WHERE id=$1`,
              [messageRequest.id]);
          }
        }

        if (mediaId) {
          const assets = await inspectSocialitySchema(client, {
            relations: ["sociality_media_assets"],
            columns: { sociality_media_assets: ["id", "owner_id", "status", "kind"] },
          });
          if (!assets.ready) {
            await client.query('ROLLBACK');
            return json({ ok: false, error: "Le stockage des pièces jointes de messagerie n'est pas configuré. Les messages texte restent disponibles.", code: "MESSAGE_MEDIA_SCHEMA_UNAVAILABLE", missingRelations: assets.missingRelations, missingColumns: assets.missingColumns }, 503);
          }
          const asset = await client.query(
            `SELECT 1 FROM public.sociality_media_assets
              WHERE id::text=$1 AND owner_id::text=$2 AND status='ready' AND kind IN ('message','asset')`,
            [mediaId, String(user.id)],
          );
          if (!asset.rows.length) { await client.query('ROLLBACK'); return json({ ok: false, error: "La pièce jointe n'est pas disponible." }, 403); }
        }

        const result = await client.query(
          `INSERT INTO sociality_messages(id,conversation_id,sender_id,content,media_id)
           VALUES($1,$2,$3,$4,$5)
           RETURNING id,conversation_id,sender_id,content,media_id,created_at`,
          [randomUUID(), id, user.id, content, mediaId],
        );
        await client.query('COMMIT');
        return json({ ok: true, message: { ...result.rows[0], media_url: mediaId ? `/api/media/${mediaId}` : "" },
          requestAccepted: messageRequest?.status === 'pending' && String(user.id) === String(messageRequest.recipient_id) }, 201);
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    });
  } catch (error) {
    console.error("SOCIALITY_MESSAGE_CREATE_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 250),
    });
    return json({ ok: false, error: "Envoi impossible.", code: "SOCIALITY_MESSAGE_CREATE_FAILED", diagnostic: { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null } }, 503);
  }
}
