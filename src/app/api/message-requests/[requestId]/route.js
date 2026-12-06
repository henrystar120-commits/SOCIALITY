import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { sameOriginRequest } from '../../../../lib/server/sociality-storage.js';
import { randomUUID } from 'node:crypto';
import { inspectSocialitySchema, schemaUnavailable, SOCIALITY_MESSAGE_SCHEMA } from '../../../../lib/server/sociality-core-schema.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const ACTIONS = new Set(['accept', 'refuse', 'ignore', 'block', 'report']);

export async function PATCH(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Action invalide.' }, 400); }
  const action = String(body?.action || '');
  const reason = String(body?.reason || '').trim().slice(0, 800);
  if (!ACTIONS.has(action) || (action === 'report' && reason.length < 8)) {
    return json({ ok: false, error: action === 'report' ? 'Ajoute une raison de signalement (8 caractères minimum).' : 'Action invalide.' }, 400);
  }
  const { requestId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(String(requestId))) return json({ ok: false, error: 'Identifiant de demande invalide.' }, 400);
  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "le traitement des demandes de message");
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      if (action === 'report') {
        const reportSchema = await inspectSocialitySchema(client, {
          relations: ['sociality_message_request_reports'],
          columns: { sociality_message_request_reports: ['id', 'request_id', 'reporter_id', 'reason', 'created_at'] },
        });
        if (!reportSchema.ready) {
          console.error('SOCIALITY_MESSAGE_REQUEST_REPORT_SCHEMA_INCOMPLETE', reportSchema);
          return schemaUnavailable(json, reportSchema, 'les signalements de demandes de message');
        }
      }
      await client.query('BEGIN');
      try {
        const found = await client.query(
          `SELECT id,conversation_id,requester_id,recipient_id,status
             FROM public.sociality_message_requests WHERE id=$1 FOR UPDATE`, [requestId]);
        const item = found.rows[0];
        if (!item || (String(item.requester_id) !== String(user.id) && String(item.recipient_id) !== String(user.id))) {
          await client.query('ROLLBACK');
          return json({ ok: false, error: 'Demande introuvable.' }, 404);
        }
        if (action === 'report') {
          await client.query(
            `INSERT INTO public.sociality_message_request_reports(id,request_id,reporter_id,reason)
             VALUES($1,$2,$3,$4) ON CONFLICT(request_id,reporter_id) DO UPDATE SET reason=EXCLUDED.reason,created_at=NOW()`,
            [randomUUID(), item.id, user.id, reason]);
          await client.query('COMMIT');
          return json({ ok: true, reported: true });
        }
        if (String(item.recipient_id) !== String(user.id)) {
          await client.query('ROLLBACK');
          return json({ ok: false, error: 'Seul le destinataire peut répondre à cette demande.' }, 403);
        }
        if (item.status !== 'pending') {
          await client.query('ROLLBACK');
          return json({ ok: false, error: 'Cette demande a déjà été traitée.' }, 409);
        }
        const nextStatus = action === 'accept' ? 'accepted'
          : action === 'refuse' ? 'refused' : action === 'ignore' ? 'ignored' : 'blocked';
        await client.query(
          `UPDATE public.sociality_message_requests SET status=$2,responded_at=NOW(),updated_at=NOW() WHERE id=$1`,
          [item.id, nextStatus]);
        if (action === 'block') {
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
            [`sociality:block:${user.id}`, `sociality:target:${item.requester_id}`],
          );
          const blockExists = await client.query(
            `SELECT 1 FROM public.sociality_user_blocks
              WHERE user_id::text=$1::text AND blocked_user_id::text=$2::text LIMIT 1`,
            [String(user.id), String(item.requester_id)],
          );
          if (!blockExists.rows.length) {
            await client.query(
              `INSERT INTO public.sociality_user_blocks(user_id,blocked_user_id) VALUES($1,$2)`,
              [user.id, item.requester_id],
            );
          }
        }
        await client.query('COMMIT');
        return json({ ok: true, status: nextStatus, conversationId: String(item.conversation_id) });
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    });
  } catch (error) {
    console.error('SOCIALITY_MESSAGE_REQUEST_ACTION_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Traitement de la demande impossible.' }, 503);
  }
}
