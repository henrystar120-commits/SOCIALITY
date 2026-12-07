import { currentUser, json, withTransaction, sameOrigin, canViewPost, notify } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';

export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const body = await request.json().catch(() => ({}));
    const type = ['like','love','laugh','wow','sad','angry'].includes(body?.type) ? body.type : 'like';
    const result = await withTransaction(async (client) => {
      const post = await canViewPost(client, id, user.user_id || user.id);
      if (!post) return null;
      const existing = await client.query('SELECT reaction_type FROM reactions WHERE user_id=$1 AND post_id=$2', [user.user_id || user.id, id]);
      let liked = true;
      if (existing.rows[0]?.reaction_type === type) {
        await client.query('DELETE FROM reactions WHERE user_id=$1 AND post_id=$2', [user.user_id || user.id, id]);
        liked = false;
      } else {
        await client.query(
          `INSERT INTO reactions(user_id,post_id,reaction_type) VALUES($1,$2,$3)
           ON CONFLICT(user_id,post_id) DO UPDATE SET reaction_type=EXCLUDED.reaction_type`,
          [user.user_id || user.id, id, type],
        );
        await notify(client, post.author_id, user.user_id || user.id, 'like', 'post', id, 'a réagi à votre publication.');
      }
      const count = await client.query('SELECT COUNT(*)::int AS total FROM reactions WHERE post_id=$1', [id]);
      await client.query('UPDATE posts SET likes_count=$1 WHERE id=$2', [count.rows[0].total, id]);
      return { liked, reaction: liked ? type : null, likesCount: count.rows[0].total };
    });
    if (!result) return json({ ok: false, error: 'Publication introuvable.' }, 404);
    return json({ ok: true, ...result });
  } catch {
    return json({ ok: false, error: 'Réaction impossible.' }, 503);
  }
}
