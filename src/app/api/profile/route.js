import { currentUser, json, query, sameOrigin } from '../../../lib/social';
export const dynamic = 'force-dynamic';
export async function PATCH(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const body = await request.json().catch(() => ({}));
  const displayName = String(body.displayName || '').trim();
  const bio = String(body.bio || '').trim();
  const website = body.website ? String(body.website).trim() : null;
  const location = body.location ? String(body.location).trim() : null;
  const avatarAssetId = body.avatarAssetId ? String(body.avatarAssetId) : null;
  const coverAssetId = body.coverAssetId ? String(body.coverAssetId) : null;
  if (!displayName || displayName.length > 80 || bio.length > 500 || (website && website.length > 255) || (location && location.length > 120)) return json({ ok: false, error: 'Informations de profil invalides.' }, 400);
  try {
    if (avatarAssetId) { const a = await query("SELECT id FROM media_assets WHERE id=$1 AND owner_id=$2 AND purpose='avatar' AND status='ready'", [avatarAssetId,user.user_id || user.id]); if (!a.rows.length) return json({ ok:false,error:'Photo de profil non confirmée.' },400); }
    if (coverAssetId) { const c = await query("SELECT id FROM media_assets WHERE id=$1 AND owner_id=$2 AND purpose='cover' AND status='ready'", [coverAssetId,user.user_id || user.id]); if (!c.rows.length) return json({ ok:false,error:'Image de couverture non confirmée.' },400); }
    const result = await query(
      `UPDATE users SET display_name=$1,bio=$2,website=$3,location=$4,is_private=COALESCE($5,is_private),
          avatar_url=COALESCE($6,avatar_url),cover_url=COALESCE($7,cover_url),updated_at=NOW()
        WHERE id=$8 RETURNING id,username,display_name,bio,website,location,is_private,avatar_url,cover_url,role,is_verified`,
      [displayName,bio,website,location,typeof body.isPrivate === 'boolean' ? body.isPrivate : null,avatarAssetId?`/api/media/${avatarAssetId}`:null,coverAssetId?`/api/media/${coverAssetId}`:null,user.user_id || user.id]);
    return json({ ok: true, user: result.rows[0] });
  } catch { return json({ ok: false, error: 'Mise à jour du profil impossible.' }, 503); }
}
