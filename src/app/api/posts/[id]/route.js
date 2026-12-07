import { currentUser, json, query, sameOrigin, canViewPost, withTransaction, isAdmin } from '../../../../lib/social';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const body = await request.json();
    const content = String(body?.content || '').trim();
    const visibility = body?.visibility;
    if (content.length > 5000 || !['public','followers','private'].includes(visibility)) return json({ ok: false, error: 'Données invalides.' }, 400);
    const result = await query(
      `UPDATE posts SET content=$1,visibility=$2,updated_at=NOW()
        WHERE id=$3 AND author_id=$4 AND deleted_at IS NULL RETURNING id,content,visibility,updated_at`,
      [content, visibility, id, user.user_id || user.id],
    );
    if (!result.rows.length) return json({ ok: false, error: 'Publication introuvable ou non autorisée.' }, 404);
    return json({ ok: true, post: result.rows[0] });
  } catch {
    return json({ ok: false, error: 'Modification impossible.' }, 503);
  }
}

export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const result = await query(
      `UPDATE posts SET deleted_at=NOW(),updated_at=NOW() WHERE id=$1 AND deleted_at IS NULL
        AND (author_id=$2 OR $3::boolean) RETURNING id`,
      [id, user.user_id || user.id, isAdmin(user)],
    );
    if (!result.rows.length) return json({ ok: false, error: 'Publication introuvable ou non autorisée.' }, 404);
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'Suppression impossible.' }, 503);
  }
}
