import { currentUser, json, query, sameOrigin, isAdmin } from '../../../../lib/social';
export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const content = String(body?.content || '').trim();
  if (!content || content.length > 2000) return json({ ok: false, error: 'Commentaire invalide.' }, 400);
  try {
    const result = await query(
      `UPDATE comments SET content=$1,updated_at=NOW(),edited_at=NOW()
        WHERE id=$2 AND author_id=$3 AND deleted_at IS NULL RETURNING id,content,updated_at`,
      [content, id, user.user_id || user.id]);
    return result.rows.length ? json({ ok: true, comment: result.rows[0] }) : json({ ok: false, error: 'Commentaire introuvable.' }, 404);
  } catch { return json({ ok: false, error: 'Modification impossible.' }, 503); }
}

export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const result = await query(
      `UPDATE comments SET deleted_at=NOW(),content='Commentaire supprimé'
        WHERE id=$1 AND deleted_at IS NULL AND (author_id=$2 OR $3::boolean)
        RETURNING post_id`, [id, user.user_id || user.id, isAdmin(user)]);
    if (!result.rows.length) return json({ ok: false, error: 'Commentaire introuvable ou non autorisé.' }, 404);
    await query(`UPDATE posts SET comments_count=(SELECT COUNT(*) FROM comments WHERE post_id=$1 AND deleted_at IS NULL) WHERE id=$1`, [result.rows[0].post_id]);
    return json({ ok: true });
  } catch { return json({ ok: false, error: 'Suppression impossible.' }, 503); }
}
