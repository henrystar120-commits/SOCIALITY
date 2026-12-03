import { db, json, currentUser } from '../../../lib/server/sociality.js';
import { getProfilePrivacyContexts, redactProfilePerson } from '../../../lib/server/profile-privacy.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query(
        `SELECT r.id,r.conversation_id,r.requester_id,r.recipient_id,r.status,r.created_at,r.responded_at,
                requester.username AS requester_username,requester.display_name AS requester_name,requester.avatar_url AS requester_avatar,
                recipient.username AS recipient_username,recipient.display_name AS recipient_name,recipient.avatar_url AS recipient_avatar,
                (SELECT COUNT(*)::int FROM sociality_messages m WHERE m.conversation_id=r.conversation_id) AS message_count,
                (SELECT m.content FROM sociality_messages m WHERE m.conversation_id=r.conversation_id
                  ORDER BY m.created_at DESC,m.id DESC LIMIT 1) AS last_message
           FROM public.sociality_message_requests r
           JOIN public.sociality_users requester ON requester.id=r.requester_id
           JOIN public.sociality_users recipient ON recipient.id=r.recipient_id
          WHERE r.requester_id=$1 OR r.recipient_id=$1
          ORDER BY CASE WHEN r.status='pending' THEN 0 ELSE 1 END,r.updated_at DESC
          LIMIT 100`, [user.id]);
      const participantIds = result.rows.map((row) => String(row.recipient_id) === String(user.id) ? row.requester_id : row.recipient_id);
      const privacyByPerson = await getProfilePrivacyContexts(client, user.id, participantIds);
      return json({ ok: true, requests: result.rows.map((row) => {
        const incoming = String(row.recipient_id) === String(user.id);
        const personId = incoming ? row.requester_id : row.recipient_id;
        const privacy = privacyByPerson.get(String(personId));
        const person = incoming
          ? { id: row.requester_id, username: row.requester_username, display_name: row.requester_name, avatar_url: row.requester_avatar }
          : { id: row.recipient_id, username: row.recipient_username, display_name: row.recipient_name, avatar_url: row.recipient_avatar };
        const safe = privacy ? redactProfilePerson(person, privacy) : { username: "membre_prive", display_name: "membre_prive", avatar_url: '' };
        return {
          id: row.id, conversationId: String(row.conversation_id), status: row.status,
          direction: incoming ? 'incoming' : 'outgoing',
          createdAt: row.created_at, respondedAt: row.responded_at,
          participant: { username: safe.username, displayName: safe.display_name, avatarUrl: safe.avatar_url },
          messageCount: Number(row.message_count || 0), lastMessage: row.last_message || ''
        };
      }) });
    });
  } catch (error) {
    console.error('SOCIALITY_MESSAGE_REQUESTS_GET_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Demandes de message indisponibles.' }, 503);
  }
}
