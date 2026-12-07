import { currentUser, json, query, withTransaction, sameOrigin } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params; const actorId = user.user_id || user.id;
  if (String(id) === String(actorId)) return json({ ok: false, error: 'Action invalide.' }, 400);
  try {
    await withTransaction(async (client) => {
      await client.query('INSERT INTO blocks(user_id,blocked_user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [actorId,id]);
      await client.query('DELETE FROM follows WHERE (follower_id=$1 AND following_id=$2) OR (follower_id=$2 AND following_id=$1)', [actorId,id]);
      await client.query('DELETE FROM follow_requests WHERE (requester_id=$1 AND recipient_id=$2) OR (requester_id=$2 AND recipient_id=$1)', [actorId,id]);
    });
    return json({ ok: true, blocked: true });
  } catch { return json({ ok: false, error: 'Blocage impossible.' }, 503); }
}
export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try { await query('DELETE FROM blocks WHERE user_id=$1 AND blocked_user_id=$2', [user.user_id || user.id,id]); return json({ ok: true, blocked: false }); }
  catch { return json({ ok: false, error: 'Déblocage impossible.' }, 503); }
}
