import { currentUser } from './sociality.js';

const ADMIN_ROLES = new Set(['admin', 'semi_admin', 'super_admin']);
const PREMIUM_TIERS = new Set(['premium', 'creator_premium', 'business_premium', 'advertiser_premium', 'creator_elite']);

export function normalizeSocialityRole(role) {
  const normalized = String(role || '').toLowerCase().replace(/[\s-]+/g, '_');
  if (normalized === 'superadmin') return 'super_admin';
  if (normalized === 'semiadmin') return 'semi_admin';
  return normalized;
}

export function hasPremiumVideoAccess(user) {
  const role = normalizeSocialityRole(user?.role);
  const tier = String(user?.subscription_tier || '').toLowerCase();
  return ADMIN_ROLES.has(role) || PREMIUM_TIERS.has(tier);
}

export async function getVisibleVideo(client, request, mediaId) {
  const viewer = await currentUser(request, client).catch(() => null);
  const viewerId = viewer?.id ? String(viewer.id) : '';
  const result = await client.query(
    `SELECT m.id,m.owner_id::text AS owner_id,m.post_id::text AS post_id,m.storage_key,
            m.storage_provider,m.mime_type,m.size_bytes,m.file_name,m.processing_status,
            p.author_id::text AS author_id,p.visibility,p.status AS post_status,
            j.id AS job_id,j.status AS job_status,j.mode AS job_mode,j.progress AS job_progress,
            j.stage AS job_stage,j.manifest_key,j.error_code,j.error_message,j.source_metadata,j.output_metadata
       FROM public.sociality_post_media m
       JOIN public.sociality_posts p ON p.id::text=m.post_id::text
       JOIN public.sociality_users u ON u.id=p.author_id
       LEFT JOIN LATERAL (
         SELECT * FROM public.sociality_video_jobs x
          WHERE x.media_id=m.id AND x.status='completed' AND x.manifest_key IS NOT NULL
          ORDER BY x.created_at DESC LIMIT 1
       ) j ON TRUE
      WHERE m.id=$1 AND (LOWER(COALESCE(m.media_type,'')) IN ('video','reel') OR LOWER(COALESCE(m.mime_type,'')) LIKE 'video/%')
        AND p.status='published' AND p.deleted_at IS NULL AND u.status='active'
        AND (COALESCE(u.is_private,FALSE)=FALSE OR p.author_id::text=$2
          OR ($2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$2 AND accepted_private_follow.following_id::text=p.author_id::text)))
        AND (p.author_id::text=$2 OR p.visibility='public'
          OR (p.visibility='followers' AND $2<>'' AND EXISTS (
            SELECT 1 FROM public.sociality_follows f
             WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
          OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (
            SELECT 1 FROM public.sociality_close_friends cf
             WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
      LIMIT 1`,
    [String(mediaId), viewerId],
  );
  const row = result.rows[0];
  return row ? { viewer, row } : { viewer, row: null };
}

export async function writeAdminAudit(client, actor, action, targetType, targetId, beforeData = {}, afterData = {}, result = 'success') {
  await client.query(
    `INSERT INTO public.sociality_admin_audit(actor_id,actor_role,action,target_type,target_id,before_data,after_data,result)
     VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)`,
    [String(actor.id), normalizeSocialityRole(actor.role), action, targetType, targetId == null ? null : String(targetId), JSON.stringify(beforeData || {}), JSON.stringify(afterData || {}), result],
  );
}
