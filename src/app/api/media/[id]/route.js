import { currentUser, json, query, sameOrigin, canAccessMedia } from '../../../../lib/social';
import { createDownloadUrl, deleteStoredObject } from '../../../../lib/media-storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const asset = await canAccessMedia({ query: (sql, params) => query(sql, params) }, id, user.user_id || user.id);
    if (!asset) return json({ ok: false, error: 'Média introuvable ou inaccessible.' }, 404);
    const url = await createDownloadUrl(asset.storage_key);
    return Response.redirect(url, 302);
  } catch (error) {
    console.error('MEDIA_READ_FAILED', { code: error?.name || 'UNKNOWN' });
    return json({ ok: false, error: 'Média indisponible.' }, 503);
  }
}

export async function DELETE(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const found = await query('SELECT * FROM media_assets WHERE id=$1 AND owner_id=$2', [id, user.user_id || user.id]);
    const asset = found.rows[0];
    if (!asset) return json({ ok: false, error: 'Média introuvable.' }, 404);
    const references = await query(
      `SELECT EXISTS(SELECT 1 FROM post_media WHERE media_asset_id=$1)
        OR EXISTS(SELECT 1 FROM stories WHERE media_asset_id=$1)
        OR EXISTS(SELECT 1 FROM messages WHERE media_asset_id=$1)
        OR EXISTS(SELECT 1 FROM users WHERE avatar_url=$2 OR cover_url=$2) AS used`, [id,`/api/media/${id}`]);
    if (references.rows[0]?.used) return json({ ok: false, error: 'Ce média est déjà utilisé.' }, 409);
    if (asset.status === 'ready') await deleteStoredObject(asset.storage_key);
    await query('DELETE FROM media_assets WHERE id=$1 AND owner_id=$2', [id, user.user_id || user.id]);
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'Suppression du média impossible.' }, 503);
  }
}
