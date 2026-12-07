import { currentUser, json, query, sameOrigin } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const story = await query("SELECT s.id,s.author_id FROM stories s JOIN users u ON u.id=s.author_id WHERE s.id=$1 AND s.expires_at>NOW() AND u.status='active' AND (s.author_id=$2 OR (s.visibility='public' AND (u.is_private=FALSE OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=s.author_id))) OR (s.visibility='followers' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=s.author_id))) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_user_id=s.author_id) OR (b.user_id=s.author_id AND b.blocked_user_id=$2))", [id,user.user_id || user.id]);
    if (!story.rows.length) return json({ ok: false, error: 'Story introuvable.' }, 404);
    await query('INSERT INTO story_views(story_id,viewer_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id,user.user_id || user.id]);
    const count = await query('SELECT COUNT(*)::int AS total FROM story_views WHERE story_id=$1', [id]);
    return json({ ok: true, viewsCount: count.rows[0].total });
  } catch { return json({ ok: false, error: 'Enregistrement de la vue impossible.' }, 503); }
}
