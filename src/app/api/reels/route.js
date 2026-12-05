import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { findMissingPublicRelations, findMissingPublicColumns, postgresDiagnostic } from "../../../lib/server/sociality-diagnostics.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REELS_REQUIRED_RELATIONS = [
  "sociality_users", "sociality_sessions", "sociality_posts", "sociality_post_media", "sociality_video_jobs",
  "sociality_reactions", "sociality_comments", "sociality_follows", "sociality_close_friends",
  "sociality_user_identity_badges", "sociality_post_saves", "sociality_post_shares",
  "sociality_profile_field_privacy",
];

const FEED_REQUIRED_COLUMNS = {
  sociality_users: ["id", "email", "username", "display_name", "avatar_url", "bio", "role", "status", "created_at", "account_type", "subscription_tier", "verification_status", "profile_banner_media_id", "profile_links", "profile_sections", "profile_customization"],
  sociality_sessions: ["user_id", "token_hash", "expires_at"],
  sociality_posts: ["id", "author_id", "content", "post_type", "visibility", "status", "created_at", "category", "hashtags", "mentions", "location", "download_allowed", "premium_no_watermark_allowed", "deleted_at"],
  sociality_post_media: ["id", "post_id", "owner_id", "media_type", "mime_type", "file_name", "storage_provider", "storage_key", "size_bytes", "position", "created_at", "processing_status", "media_data"],
  sociality_reactions: ["post_id", "user_id", "reaction", "created_at"],
  sociality_comments: ["id", "post_id", "author_id", "content", "created_at"],
  sociality_follows: ["follower_id", "following_id"],
  sociality_close_friends: ["owner_id", "friend_id"],
  sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
  sociality_post_saves: ["user_id", "post_id", "created_at"],
  sociality_post_shares: ["id", "user_id", "post_id", "share_target", "created_at"],
  sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
  sociality_video_jobs: ["media_id", "status", "manifest_key", "created_at"],
};

export async function GET(request) {
  try {
    const url = new URL(request.url);
    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '18', 10);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(30, rawLimit)) : 18;
    let cursor = null;
    const cursorToken = url.searchParams.get('cursor');
    if (cursorToken) {
      try {
        cursor = JSON.parse(Buffer.from(cursorToken, 'base64url').toString('utf8'));
        if (!cursor || typeof cursor.createdAt !== 'string' || !Number.isFinite(Date.parse(cursor.createdAt)) || typeof cursor.id !== 'string' || cursor.id.length > 160) cursor = null;
      } catch { cursor = null; }
      if (!cursor) return json({ ok: false, error: 'Curseur de pagination invalide.' }, 400);
    }
    return await db(async (client) => {
      const missingRelations = await findMissingPublicRelations(client, REELS_REQUIRED_RELATIONS);
      if (missingRelations.length) {
        console.error("SOCIALITY_REELS_SCHEMA_INCOMPLETE", { missingRelations });
        return json({ ok: false, error: "Le schéma du flux Réels est incomplet.", code: "42P01", missingRelations }, 503);
      }
      const missingColumns = await findMissingPublicColumns(client, FEED_REQUIRED_COLUMNS);
      if (missingColumns.length) {
        console.error("SOCIALITY_FEED_SCHEMA_COLUMNS_INCOMPLETE", { missingColumns });
        return json({ ok: false, error: "Des colonnes nécessaires au fil SOCIALITY sont absentes.", code: "42703", missingColumns }, 503);
      }
      const viewer = await currentUser(request, client);
      const viewerId = viewer?.id ? String(viewer.id) : "";
      const result = await client.query(
        `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.status,p.created_at,
                p.category,p.hashtags,p.mentions,p.location,p.download_allowed,p.premium_no_watermark_allowed,
                u.username,u.display_name,u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM public.sociality_user_identity_badges b WHERE b.user_id=u.id AND b.badge_key IS NOT NULL
                    AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                (SELECT COUNT(DISTINCT r.user_id)::int FROM public.sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
                (SELECT COUNT(*)::int FROM public.sociality_comments c WHERE c.post_id=p.id) AS comments_count,
                (SELECT r.reaction FROM public.sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$1 ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
                CASE WHEN $1='' THEN FALSE ELSE EXISTS (SELECT 1 FROM public.sociality_reactions r WHERE r.post_id=p.id AND r.user_id::text=$1) END AS liked_by_me,
                CASE WHEN $1='' THEN FALSE ELSE EXISTS (SELECT 1 FROM public.sociality_post_saves s WHERE s.post_id=p.id AND s.user_id::text=$1) END AS saved_by_me,
                (SELECT COUNT(*)::int FROM public.sociality_post_shares sh WHERE sh.post_id=p.id) AS shares_count,
                COALESCE((SELECT json_agg(json_build_object('id',m.id,
                  'url',CASE WHEN completed_job.status='completed' AND completed_job.manifest_key IS NOT NULL
                    THEN '/api/video/stream/' || m.id || '?file=master.m3u8' ELSE '/api/posts/media/' || m.id END,
                  'original_url','/api/posts/media/' || m.id,
                  'compatible_url',CASE WHEN completed_job.status='completed' AND completed_job.manifest_key IS NOT NULL
                    THEN '/api/video/stream/' || m.id || '?file=compatibility%2Fplayback.mp4' ELSE NULL END,
                  'processing_status',COALESCE(latest_job.status,m.processing_status,'not_requested'),
                  'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
                  ORDER BY m.position,m.created_at)
                  FROM public.sociality_post_media m
                  LEFT JOIN LATERAL (
                    SELECT vj.status,vj.manifest_key FROM public.sociality_video_jobs vj
                    WHERE vj.media_id=m.id AND vj.status='completed' AND vj.manifest_key IS NOT NULL
                    ORDER BY vj.created_at DESC LIMIT 1
                  ) completed_job ON TRUE
                  LEFT JOIN LATERAL (
                    SELECT vj.status FROM public.sociality_video_jobs vj
                    WHERE vj.media_id=m.id ORDER BY vj.created_at DESC LIMIT 1
                  ) latest_job ON TRUE
                  WHERE m.post_id=p.id::text),'[]'::json) AS media_items
           FROM public.sociality_posts p JOIN public.sociality_users u ON u.id=p.author_id
          WHERE p.status='published' AND p.deleted_at IS NULL AND u.status='active'
            AND ($2::timestamptz IS NULL OR (p.created_at,p.id::text) < ($2::timestamptz,$3::text))
            AND EXISTS (
              SELECT 1 FROM public.sociality_post_media vm
               WHERE vm.post_id=p.id::text
                 AND (LOWER(COALESCE(vm.media_type,'')) IN ('video','reel')
                   OR LOWER(COALESCE(vm.mime_type,'')) LIKE 'video/%')
            )
            AND (COALESCE(u.is_private,FALSE)=FALSE OR p.author_id::text=$1
              OR ($1<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$1 AND accepted_private_follow.following_id::text=p.author_id::text)))
            AND (p.author_id::text=$1 OR p.visibility='public'
              OR (p.visibility='followers' AND $1<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$1 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND $1<>'' AND EXISTS (SELECT 1 FROM public.sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$1)))
          ORDER BY p.created_at DESC,p.id::text DESC LIMIT $4`, [viewerId, cursor?.createdAt || null, cursor?.id || null, limit],
      );
      const rows = result.rows;
      const privacyByAuthor = await getProfilePrivacyContexts(client, viewerId, rows.map((row) => row.author_id));
      const safeRows = rows.flatMap((row) => {
        const privacy = privacyByAuthor.get(String(row.author_id));
        if (privacy && !privacy.canView("posts")) return [];
        if (!privacy) return [row];
        return [{
          ...row,
          ...redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, privacy),
          account_type: privacy.canView("account_type") ? row.account_type : "personal",
          location: privacy.canView("location") ? row.location : null,
        }];
      });
      const last = rows.at(-1);
      const nextCursor = rows.length === limit && last ? Buffer.from(JSON.stringify({ createdAt: new Date(last.created_at).toISOString(), id: String(last.id) })).toString('base64url') : null;
      const deletedResult = await client.query(
        `SELECT id::text AS id FROM public.sociality_posts WHERE deleted_at IS NOT NULL`,
      );
      return json({ ok: true, posts: safeRows, nextCursor, hasMore: Boolean(nextCursor), deletedPostIds: deletedResult.rows.map((row) => row.id) });
    });
  } catch (error) {
    const diagnostic = postgresDiagnostic(error);
    console.error("SOCIALITY_REELS_GET_FAILED", diagnostic);
    return json({ ok: false, error: "Le flux Réels est momentanément indisponible.", ...diagnostic }, 503);
  }
}
