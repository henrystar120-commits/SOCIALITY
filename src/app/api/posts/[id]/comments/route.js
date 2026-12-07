import { randomUUID } from 'node:crypto';
import { currentUser, json, query, withTransaction, sameOrigin, canViewPost, notify } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    if (!await canViewPost({ query }, id, user.user_id || user.id)) return json({ ok: false, error: 'Publication introuvable.' }, 404);
    const result = await query(
      `SELECT c.id,c.post_id,c.parent_id,c.content,c.created_at,c.updated_at,
              u.id AS author_id,u.username,u.display_name,u.avatar_url,
              EXISTS(SELECT 1 FROM comment_reactions cr WHERE cr.comment_id=c.id AND cr.user_id=$2) AS liked_by_me,
              (SELECT COUNT(*)::int FROM comment_reactions cr WHERE cr.comment_id=c.id) AS likes_count
         FROM comments c JOIN users u ON u.id=c.author_id
        WHERE c.post_id=$1 AND c.deleted_at IS NULL ORDER BY c.created_at ASC LIMIT 200`,
      [id, user.user_id || user.id],
    );
    return json({ ok: true, comments: result.rows });
  } catch {
    return json({ ok: false, error: 'Commentaires indisponibles.' }, 503);
  }
}

export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const body = await request.json();
    const content = String(body?.content || '').trim();
    const parentId = body?.parentId || null;
    if (!content || content.length > 2000) return json({ ok: false, error: 'Commentaire invalide.' }, 400);
    const comment = await withTransaction(async (client) => {
      const post = await canViewPost(client, id, user.user_id || user.id);
      if (!post) return null;
      if (parentId) {
        const parent = await client.query('SELECT id FROM comments WHERE id=$1 AND post_id=$2 AND parent_id IS NULL AND deleted_at IS NULL', [parentId, id]);
        if (!parent.rows.length) throw Object.assign(new Error('Commentaire parent introuvable.'), { status: 400 });
      }
      const commentId = randomUUID();
      const result = await client.query(
        `INSERT INTO comments(id,post_id,author_id,parent_id,content) VALUES($1,$2,$3,$4,$5)
         RETURNING id,post_id,parent_id,content,created_at`,
        [commentId, id, user.user_id || user.id, parentId, content],
      );
      const count = await client.query('SELECT COUNT(*)::int AS total FROM comments WHERE post_id=$1 AND deleted_at IS NULL', [id]);
      await client.query('UPDATE posts SET comments_count=$1 WHERE id=$2', [count.rows[0].total, id]);
      await notify(client, post.author_id, user.user_id || user.id, 'comment', 'post', id, 'a commenté votre publication.');
      return result.rows[0];
    });
    if (!comment) return json({ ok: false, error: 'Publication introuvable.' }, 404);
    return json({ ok: true, comment: { ...comment, username: user.username, display_name: user.display_name, avatar_url: user.avatar_url } }, 201);
  } catch (error) {
    if (error.status) return json({ ok: false, error: error.message }, error.status);
    return json({ ok: false, error: 'Envoi du commentaire impossible.' }, 503);
  }
}
