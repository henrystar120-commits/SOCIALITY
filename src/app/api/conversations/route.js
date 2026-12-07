import { randomUUID } from 'node:crypto';
import { currentUser, json, query, withTransaction, sameOrigin, notify } from '../../../lib/social';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const userId = user.user_id || user.id;
  try {
    const result = await query(
      `SELECT c.id,c.is_group,c.name,c.updated_at,
              (SELECT json_agg(json_build_object('id',u.id,'username',u.username,'displayName',u.display_name,'avatarUrl',u.avatar_url))
                 FROM conversation_members cm2 JOIN users u ON u.id=cm2.user_id
                WHERE cm2.conversation_id=c.id AND cm2.user_id<>$1) AS participants,
              (SELECT json_build_object('id',m.id,'content',m.content,'createdAt',m.created_at,'senderId',m.sender_id)
                 FROM messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message,
              (SELECT COUNT(*)::int FROM messages m WHERE m.conversation_id=c.id AND m.sender_id<>$1 AND m.deleted_at IS NULL
                 AND m.created_at>COALESCE(cm.last_read_at,'1970-01-01'::timestamptz)) AS unread_count
         FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id
        WHERE cm.user_id=$1 ORDER BY c.updated_at DESC LIMIT 100`, [userId]);
    return json({ ok: true, conversations: result.rows });
  } catch { return json({ ok: false, error: 'Conversations indisponibles.' }, 503); }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  try {
    const body = await request.json();
    const target = body?.userId ? String(body.userId) : null;
    const groupName = String(body?.name || '').trim();
    const participants = Array.isArray(body?.participantIds) ? [...new Set(body.participantIds.map(String))] : target ? [target] : [];
    const memberIds = [...new Set([user.user_id || user.id, ...participants])];
    if (memberIds.length < 2 || memberIds.length > 20 || groupName.length > 120 || memberIds.includes('')) return json({ ok: false, error: 'Participants invalides.' }, 400);
    const result = await withTransaction(async (client) => {
      const active = await client.query("SELECT id FROM users WHERE id=ANY($1::uuid[]) AND status='active'", [memberIds]);
      if (active.rows.length !== memberIds.length) throw Object.assign(new Error('Un participant est introuvable.'), { status: 404 });
      const blocked = await client.query('SELECT 1 FROM blocks WHERE (user_id=$1 AND blocked_user_id=ANY($2::uuid[])) OR (blocked_user_id=$1 AND user_id=ANY($2::uuid[])) LIMIT 1', [user.user_id || user.id,participants]);
      if (blocked.rows.length) throw Object.assign(new Error('Une conversation avec ce membre n’est pas autorisée.'), { status: 403 });
      if (memberIds.length === 2) {
        const existing = await client.query(
          `SELECT c.id FROM conversations c
            WHERE c.is_group=FALSE
              AND EXISTS(SELECT 1 FROM conversation_members a WHERE a.conversation_id=c.id AND a.user_id=$1)
              AND EXISTS(SELECT 1 FROM conversation_members b WHERE b.conversation_id=c.id AND b.user_id=$2)
              AND (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id=c.id)=2 LIMIT 1`,
          memberIds);
        if (existing.rows.length) return { id: existing.rows[0].id, existing: true };
      }
      const conversationId = randomUUID();
      await client.query('INSERT INTO conversations(id,is_group,name,created_by) VALUES($1,$2,$3,$4)', [conversationId,memberIds.length>2,groupName || null,user.user_id || user.id]);
      for (const id of memberIds) await client.query('INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2)', [conversationId,id]);
      return { id: conversationId, existing: false };
    });
    return json({ ok: true, conversation: result }, result.existing ? 200 : 201);
  } catch (error) { return json({ ok: false, error: error.message || 'Création de conversation impossible.' }, error.status || 503); }
}
