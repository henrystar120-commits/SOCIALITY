import { currentUser, json, query, withTransaction, sameOrigin, notify } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id: targetId } = await context.params;
  const actorId = user.user_id || user.id;
  if (String(targetId) === String(actorId)) return json({ ok: false, error: 'Tu ne peux pas te suivre toi-même.' }, 400);
  try {
    const outcome = await withTransaction(async (client) => {
      const target = await client.query("SELECT id,is_private,status FROM users WHERE id=$1 AND status='active'", [targetId]);
      if (!target.rows.length) return null;
      const blocked = await client.query('SELECT 1 FROM blocks WHERE (user_id=$1 AND blocked_user_id=$2) OR (user_id=$2 AND blocked_user_id=$1)', [actorId,targetId]);
      if (blocked.rows.length) throw Object.assign(new Error('Interaction impossible.'), { status: 403 });
      const alreadyFollowing = await client.query('SELECT 1 FROM follows WHERE follower_id=$1 AND following_id=$2', [actorId,targetId]);
      if (alreadyFollowing.rows.length) return { following: true };
      if (target.rows[0].is_private) {
        const requestResult = await client.query(
          `INSERT INTO follow_requests(requester_id,recipient_id,status) VALUES($1,$2,'pending')
           ON CONFLICT(requester_id,recipient_id) DO UPDATE SET status='pending',updated_at=NOW()
           RETURNING id`, [actorId,targetId]);
        await notify(client,targetId,actorId,'follow_request','user',actorId,'souhaite vous suivre.');
        return { requested: true, requestId: requestResult.rows[0].id };
      }
      await client.query('INSERT INTO follows(follower_id,following_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [actorId,targetId]);
      await notify(client,targetId,actorId,'follow','user',actorId,'a commencé à vous suivre.');
      return { following: true };
    });
    if (!outcome) return json({ ok: false, error: 'Compte introuvable.' }, 404);
    return json({ ok: true, ...outcome });
  } catch (error) { return json({ ok: false, error: error.message || 'Abonnement impossible.' }, error.status || 503); }
}
export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id: targetId } = await context.params;
  try {
    await query('DELETE FROM follows WHERE follower_id=$1 AND following_id=$2', [user.user_id || user.id,targetId]);
    await query("DELETE FROM follow_requests WHERE requester_id=$1 AND recipient_id=$2 AND status='pending'", [user.user_id || user.id,targetId]);
    return json({ ok: true, following: false });
  } catch { return json({ ok: false, error: 'Désabonnement impossible.' }, 503); }
}
