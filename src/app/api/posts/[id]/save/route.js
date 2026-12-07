import { currentUser, json, query, sameOrigin, canViewPost } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params; const userId = user.user_id || user.id;
  try {
    if (!await canViewPost({ query }, id, userId)) return json({ ok: false, error: 'Publication introuvable.' }, 404);
    const existing = await query('SELECT 1 FROM saved_posts WHERE user_id=$1 AND post_id=$2', [userId,id]);
    if (existing.rows.length) await query('DELETE FROM saved_posts WHERE user_id=$1 AND post_id=$2', [userId,id]);
    else await query('INSERT INTO saved_posts(user_id,post_id) VALUES($1,$2)', [userId,id]);
    return json({ ok: true, saved: !existing.rows.length });
  } catch { return json({ ok: false, error: 'Enregistrement impossible.' }, 503); }
}
