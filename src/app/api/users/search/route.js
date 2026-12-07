import { currentUser, json, query } from '../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const q = String(new URL(request.url).searchParams.get('q') || '').trim().replace(/^@/,'').slice(0,40);
  if (q.length < 2) return json({ ok: true, users: [] });
  try {
    const result = await query(
      `SELECT u.id,u.username,u.display_name,u.avatar_url,u.is_verified,u.is_private,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.following_id=u.id) AS followed_by_me
         FROM users u WHERE u.status='active' AND u.id<>$1
          AND (u.username ILIKE '%'||$2||'%' OR u.display_name ILIKE '%'||$2||'%')
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$1 AND b.blocked_user_id=u.id) OR (b.user_id=u.id AND b.blocked_user_id=$1))
        ORDER BY followed_by_me DESC,u.username LIMIT 20`, [user.user_id || user.id,q]);
    return json({ ok: true, users: result.rows });
  } catch { return json({ ok: false, error: 'Recherche indisponible.' }, 503); }
}
