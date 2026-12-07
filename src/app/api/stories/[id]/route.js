import { currentUser, json, query, sameOrigin, isAdmin } from '../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const result = await query('DELETE FROM stories WHERE id=$1 AND (author_id=$2 OR $3::boolean) RETURNING id', [id,user.user_id || user.id,isAdmin(user)]);
    return result.rows.length ? json({ ok: true }) : json({ ok: false, error: 'Story introuvable ou non autorisée.' }, 404);
  } catch { return json({ ok: false, error: 'Suppression impossible.' }, 503); }
}
