import { currentUser, json, withTransaction, sameOrigin, canViewPost, notify } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';

export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const result = await withTransaction(async (client) => {
      const comment = await client.query('SELECT id,post_id,author_id FROM comments WHERE id=$1 AND deleted_at IS NULL', [id]);
      if (!comment.rows.length || !await canViewPost(client, comment.rows[0].post_id, user.user_id || user.id)) return null;
      const existing = await client.query('SELECT 1 FROM comment_reactions WHERE comment_id=$1 AND user_id=$2', [id, user.user_id || user.id]);
      const liked = !existing.rows.length;
      if (liked) {
        await client.query('INSERT INTO comment_reactions(comment_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, user.user_id || user.id]);
        await notify(client, comment.rows[0].author_id, user.user_id || user.id, 'like', 'comment', id, 'a aimé votre commentaire.');
      } else {
        await client.query('DELETE FROM comment_reactions WHERE comment_id=$1 AND user_id=$2', [id, user.user_id || user.id]);
      }
      const count = await client.query('SELECT COUNT(*)::int AS total FROM comment_reactions WHERE comment_id=$1', [id]);
      await client.query('UPDATE comments SET likes_count=$1 WHERE id=$2', [count.rows[0].total, id]);
      return { liked, likesCount: count.rows[0].total };
    });
    if (!result) return json({ ok: false, error: 'Commentaire introuvable.' }, 404);
    return json({ ok: true, ...result });
  } catch { return json({ ok: false, error: 'Réaction impossible.' }, 503); }
}
