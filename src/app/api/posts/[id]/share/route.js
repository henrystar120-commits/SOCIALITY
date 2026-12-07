import { currentUser, json, query, withTransaction, sameOrigin, canViewPost, notify } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const post = await canViewPost({ query }, id, user.user_id || user.id);
    if (!post) return json({ ok: false, error: 'Publication introuvable.' }, 404);
    const sharesCount = await withTransaction(async (client) => {
      const updated = await client.query('UPDATE posts SET shares_count=shares_count+1 WHERE id=$1 RETURNING shares_count', [id]);
      await notify(client, post.author_id, user.user_id || user.id, 'share', 'post', id, 'a partagé votre publication.');
      return updated.rows[0].shares_count;
    });
    return json({ ok: true, sharesCount });
  } catch { return json({ ok: false, error: 'Partage impossible.' }, 503); }
}
