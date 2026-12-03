import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const viewer = await currentUser(request, client).catch(() => null);
      const viewerId = viewer?.id ? String(viewer.id) : "";
      const result = await client.query(
        `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,
                p.category,p.hashtags,p.mentions,p.location,
                u.username,u.display_name,u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM sociality_user_identity_badges b WHERE b.user_id=u.id
                    AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                (SELECT COUNT(DISTINCT r.user_id)::int FROM sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
                (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id=p.id) AS comments_count,
                (SELECT r.reaction FROM sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$1 ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
                CASE WHEN $1='' THEN FALSE ELSE EXISTS (SELECT 1 FROM sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$1) END AS liked_by_me,
                COALESCE((SELECT json_agg(json_build_object('id',m.id,
                  'url',CASE WHEN latest_job.status='completed' AND latest_job.manifest_key IS NOT NULL
                    THEN '/api/video/stream/' || m.id || '?file=master.m3u8' ELSE '/api/posts/media/' || m.id END,
                  'original_url','/api/posts/media/' || m.id,
                  'processing_status',COALESCE(latest_job.status,m.processing_status,'not_requested'),
                  'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
                  ORDER BY m.position,m.created_at)
                  FROM sociality_post_media m
                  LEFT JOIN LATERAL (
                    SELECT vj.status,vj.manifest_key FROM sociality_video_jobs vj
                    WHERE vj.media_id=m.id ORDER BY vj.created_at DESC LIMIT 1
                  ) latest_job ON TRUE
                  WHERE m.post_id=p.id::text),'[]'::json) AS media_items
           FROM sociality_posts p JOIN sociality_users u ON u.id=p.author_id
          WHERE p.status='published' AND u.status='active'
            AND EXISTS (
              SELECT 1 FROM sociality_post_media vm
               WHERE vm.post_id=p.id::text
                 AND (LOWER(COALESCE(vm.media_type,'')) IN ('video','reel')
                   OR LOWER(COALESCE(vm.mime_type,'')) LIKE 'video/%')
            )
            AND (p.author_id::text=$1 OR p.visibility='public'
              OR (p.visibility='followers' AND $1<>'' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$1 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND $1<>'' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$1)))
          ORDER BY p.created_at DESC LIMIT 60`, [viewerId],
      );
      return json({ ok: true, posts: result.rows });
    });
  } catch (error) {
    console.error("SOCIALITY_REELS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Le flux Réels est momentanément indisponible.", code: error?.code || "DATABASE_ERROR" }, 503);
  }
}
