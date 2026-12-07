import { currentUser, json, query, withTransaction, sameOrigin, notify, UUID_RE } from '../../../lib/social';
export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const userId = user.user_id || user.id;
  try {
    const result = await query(
      `SELECT s.id,s.author_id,s.media_type,s.media_url,s.media_asset_id,s.thumbnail_url,s.caption,s.visibility,s.duration_ms,s.created_at,s.expires_at,
              u.username,u.display_name,u.avatar_url,u.is_verified,
              EXISTS(SELECT 1 FROM story_views v WHERE v.story_id=s.id AND v.viewer_id=$1) AS viewed_by_me,
              (SELECT COUNT(*)::int FROM story_views v WHERE v.story_id=s.id) AS views_count
         FROM stories s JOIN users u ON u.id=s.author_id
        WHERE s.expires_at>NOW() AND u.status='active'
          AND (
            s.author_id=$1
            OR (s.visibility='public' AND (u.is_private=FALSE OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.following_id=s.author_id)))
            OR (s.visibility='followers' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.following_id=s.author_id))
          )
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$1 AND b.blocked_user_id=s.author_id) OR (b.user_id=s.author_id AND b.blocked_user_id=$1))
        ORDER BY s.created_at ASC`, [userId]);
    const grouped = new Map();
    for (const row of result.rows) {
      const key = String(row.author_id);
      if (!grouped.has(key)) grouped.set(key, { user: { id: key, username: row.username, displayName: row.display_name, avatarUrl: row.avatar_url, isVerified: row.is_verified }, stories: [] });
      grouped.get(key).stories.push({ id: row.id, mediaType: row.media_type, mediaUrl: row.media_asset_id ? `/api/media/${row.media_asset_id}` : row.media_url, caption: row.caption || '', durationMs: row.duration_ms, createdAt: row.created_at, expiresAt: row.expires_at, viewedByMe: row.viewed_by_me, viewsCount: row.views_count });
    }
    return json({ ok: true, stories: [...grouped.values()] });
  } catch { return json({ ok: false, error: 'Stories indisponibles.' }, 503); }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  try {
    const body = await request.json();
    const mediaAssetId = String(body?.mediaAssetId || '');
    const caption = String(body?.caption || '').trim();
    const visibility = ['public','followers'].includes(body?.visibility) ? body.visibility : 'public';
    if (!UUID_RE.test(mediaAssetId) || caption.length > 500) return json({ ok: false, error: 'Story invalide.' }, 400);
    const story = await withTransaction(async (client) => {
      const media = await client.query("SELECT id,mime_type FROM media_assets WHERE id=$1 AND owner_id=$2 AND status='ready' AND purpose='story'", [mediaAssetId,user.user_id || user.id]);
      if (!media.rows.length) throw Object.assign(new Error('Média de story non confirmé.'), { status: 400 });
      const type = media.rows[0].mime_type.startsWith('video/') ? 'video' : 'image';
      const result = await client.query(
        `INSERT INTO stories(author_id,media_type,media_url,media_asset_id,caption,visibility,duration_ms,expires_at)
         VALUES($1,$2,$3,$4,$5,$6,5000,NOW()+INTERVAL '24 hours') RETURNING id,created_at,expires_at`,
        [user.user_id || user.id,type,`/api/media/${mediaAssetId}`,mediaAssetId,caption,visibility]);
      return result.rows[0];
    });
    return json({ ok: true, story }, 201);
  } catch (error) { return json({ ok: false, error: error.message || 'Publication de la story impossible.' }, error.status || 503); }
}
