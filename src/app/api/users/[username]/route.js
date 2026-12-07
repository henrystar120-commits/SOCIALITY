import { currentUser, json, query } from '../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function GET(request, context) {
  const viewer = await currentUser(); if (!viewer) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { username } = await context.params;
  try {
    const result = await query(
      `SELECT u.id,u.username,u.display_name,u.bio,u.avatar_url,u.cover_url,u.website,u.location,u.is_verified,u.is_private,u.created_at,
              EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=u.id) AS followed_by_me,
              EXISTS(SELECT 1 FROM follow_requests fr WHERE fr.requester_id=$2 AND fr.recipient_id=u.id AND fr.status='pending') AS request_pending,
              (SELECT COUNT(*)::int FROM follows f WHERE f.following_id=u.id) AS followers_count,
              (SELECT COUNT(*)::int FROM follows f WHERE f.follower_id=u.id) AS following_count
         FROM users u WHERE LOWER(u.username)=LOWER($1) AND u.status='active'
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_user_id=u.id) OR (b.user_id=u.id AND b.blocked_user_id=$2)) LIMIT 1`,
      [username,viewer.user_id || viewer.id]);
    if (!result.rows.length) return json({ ok: false, error: 'Profil introuvable.' }, 404);
    const profile = result.rows[0];
    if (profile.is_private && !profile.followed_by_me && String(profile.id) !== String(viewer.user_id || viewer.id)) return json({ ok: true, profile: { ...profile, bio: '', website: null, location: null, privateLocked: true }, posts: [] });
    const feedMod = await import('../../../../lib/feed');
    const posts = await feedMod.listFeed(viewer.user_id || viewer.id, { authorId: profile.id, limit: 30 });
    return json({ ok: true, profile, posts });
  } catch { return json({ ok: false, error: 'Profil indisponible.' }, 503); }
}
