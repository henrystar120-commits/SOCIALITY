import { currentUser, json, query, withTransaction, sameOrigin, notify } from '../../../lib/social';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const mode = new URL(request.url).searchParams.get('mode') || 'following';
  const userId = user.user_id || user.id;
  try {
    const result = mode === 'requests'
      ? await query(`SELECT fr.id,fr.created_at,u.id AS user_id,u.username,u.display_name,u.avatar_url FROM follow_requests fr JOIN users u ON u.id=fr.requester_id WHERE fr.recipient_id=$1 AND fr.status='pending' ORDER BY fr.created_at DESC LIMIT 50`, [userId])
      : mode === 'followers'
      ? await query(`SELECT u.id,u.username,u.display_name,u.avatar_url FROM follows f JOIN users u ON u.id=f.follower_id WHERE f.following_id=$1 ORDER BY f.created_at DESC LIMIT 100`, [userId])
      : await query(`SELECT u.id,u.username,u.display_name,u.avatar_url FROM follows f JOIN users u ON u.id=f.following_id WHERE f.follower_id=$1 ORDER BY f.created_at DESC LIMIT 100`, [userId]);
    return json({ ok: true, [mode]: result.rows });
  } catch { return json({ ok: false, error: 'Abonnements indisponibles.' }, 503); }
}
export async function PATCH(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const body = await request.json().catch(() => ({}));
  if (!body?.requestId || !['accept','reject'].includes(body.action)) return json({ ok: false, error: 'Action invalide.' }, 400);
  try {
    const accepted = await withTransaction(async (client) => {
      const found = await client.query("UPDATE follow_requests SET status=$1,updated_at=NOW() WHERE id=$2 AND recipient_id=$3 AND status='pending' RETURNING requester_id", [body.action === 'accept' ? 'accepted' : 'rejected', body.requestId, user.user_id || user.id]);
      if (!found.rows.length) return false;
      if (body.action === 'accept') {
        await client.query('INSERT INTO follows(follower_id,following_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [found.rows[0].requester_id,user.user_id || user.id]);
        await notify(client,found.rows[0].requester_id,user.user_id || user.id,'follow','user',user.user_id || user.id,'a accepté votre demande d’abonnement.');
      }
      return true;
    });
    if (!accepted) return json({ ok: false, error: 'Demande introuvable.' }, 404);
    return json({ ok: true });
  } catch { return json({ ok: false, error: 'Traitement de la demande impossible.' }, 503); }
}
