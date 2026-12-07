import { currentUser, json, query, sameOrigin } from '../../../../../lib/social';
import { headStoredObject, readStoredObjectPrefix, mediaSignatureMatches, deleteStoredObject } from '../../../../../lib/media-storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const result = await query('SELECT * FROM media_assets WHERE id=$1 AND owner_id=$2', [id, user.user_id || user.id]);
    const asset = result.rows[0];
    if (!asset) return json({ ok: false, error: 'Média introuvable.' }, 404);
    if (asset.status === 'ready') return json({ ok: true, media: { id, url: `/api/media/${id}` } });
    if (new Date(asset.expires_at).getTime() < Date.now()) return json({ ok: false, error: 'Le ticket de téléversement a expiré.' }, 410);
    const remote = await headStoredObject(asset.storage_key);
    const actualSize = Number(remote.ContentLength || 0);
    const actualType = String(remote.ContentType || '').split(';')[0].toLowerCase();
    if (actualSize !== Number(asset.size_bytes) || actualType !== asset.mime_type) {
      await deleteStoredObject(asset.storage_key).catch(()=>{});
      await query("UPDATE media_assets SET status='failed' WHERE id=$1", [id]);
      return json({ ok: false, error: 'Le fichier reçu ne correspond pas aux informations annoncées.' }, 422);
    }
    const prefix = await readStoredObjectPrefix(asset.storage_key, 16);
    if (!mediaSignatureMatches(prefix, asset.mime_type)) {
      await deleteStoredObject(asset.storage_key).catch(()=>{});
      await query("UPDATE media_assets SET status='failed' WHERE id=$1", [id]);
      return json({ ok: false, error: 'Le contenu du fichier ne correspond pas à son format annoncé.' }, 415);
    }
    await query("UPDATE media_assets SET status='ready',ready_at=NOW() WHERE id=$1 AND owner_id=$2", [id, user.user_id || user.id]);
    return json({ ok: true, media: { id, url: `/api/media/${id}`, mimeType: asset.mime_type, sizeBytes: actualSize } });
  } catch (error) {
    console.error('MEDIA_COMPLETE_FAILED', { code: error?.name || error?.Code || 'UNKNOWN' });
    return json({ ok: false, error: 'Impossible de confirmer le média. Vérifie la configuration du stockage.' }, 503);
  }
}
