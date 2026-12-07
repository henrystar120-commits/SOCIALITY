import { query } from './db';

export async function listFeed(userId, { before = null, beforeId = null, limit = 20, authorId = null } = {}) {
  const { rows } = await query(
    `SELECT p.id,p.author_id,p.content,p.visibility,p.likes_count,p.comments_count,p.shares_count,p.created_at,p.updated_at,
            u.username,u.display_name,u.avatar_url,u.is_verified,
            EXISTS(SELECT 1 FROM reactions r WHERE r.post_id=p.id AND r.user_id=$1) AS liked_by_me,
            EXISTS(SELECT 1 FROM saved_posts s WHERE s.post_id=p.id AND s.user_id=$1) AS saved_by_me,
            COALESCE((SELECT json_agg(json_build_object(
              'id',pm.id,'url',COALESCE('/api/media/'||pm.media_asset_id::text,pm.url),
              'type',pm.media_type,'thumbnailUrl',pm.thumbnail_url,'width',pm.width,'height',pm.height,
              'durationMs',pm.duration_ms) ORDER BY pm.position)
              FROM post_media pm WHERE pm.post_id=p.id),'[]'::json) AS media
       FROM posts p JOIN users u ON u.id=p.author_id
      WHERE p.deleted_at IS NULL AND u.status='active'
        AND ($2::timestamptz IS NULL OR
             ($3::uuid IS NULL AND p.created_at<$2::timestamptz) OR
             ($3::uuid IS NOT NULL AND (p.created_at,p.id)<($2::timestamptz,$3::uuid)))
        AND ($4::uuid IS NULL OR p.author_id=$4::uuid)
        AND (p.author_id=$1 OR p.visibility='public' OR
             (p.visibility='followers' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.following_id=p.author_id)))
        AND (u.is_private=FALSE OR p.author_id=$1 OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$1 AND f.following_id=p.author_id))
        AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$1 AND b.blocked_user_id=p.author_id)
                                                  OR (b.user_id=p.author_id AND b.blocked_user_id=$1))
      ORDER BY p.created_at DESC,p.id DESC LIMIT $5`,
    [userId, before, beforeId, authorId, Math.min(50, Math.max(1, limit))],
  );
  return rows.map((row) => ({
    id: row.id, authorId: row.author_id, content: row.content || '', visibility: row.visibility,
    likesCount: Number(row.likes_count || 0), commentsCount: Number(row.comments_count || 0), sharesCount: Number(row.shares_count || 0),
    createdAt: row.created_at, updatedAt: row.updated_at,
    author: { username: row.username, displayName: row.display_name, avatarUrl: row.avatar_url, isVerified: row.is_verified },
    likedByMe: row.liked_by_me, savedByMe: row.saved_by_me, media: row.media || [],
  }));
}
