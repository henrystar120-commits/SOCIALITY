const PHOTO_REQUIRED = [
  ["sociality_users", "id"],
  ["sociality_users", "username"],
  ["sociality_users", "display_name"],
  ["sociality_users", "avatar_url"],
  ["sociality_users", "role"],
  ["sociality_users", "account_type"],
  ["sociality_users", "subscription_tier"],
  ["sociality_users", "verification_status"],
  ["sociality_posts", "id"],
  ["sociality_posts", "author_id"],
  ["sociality_posts", "content"],
  ["sociality_posts", "post_type"],
  ["sociality_posts", "visibility"],
  ["sociality_posts", "status"],
  ["sociality_posts", "created_at"],
  ["sociality_posts", "category"],
  ["sociality_posts", "hashtags"],
  ["sociality_posts", "mentions"],
  ["sociality_posts", "location"],
  ["sociality_posts", "download_allowed"],
  ["sociality_posts", "premium_no_watermark_allowed"],
  ["sociality_post_media", "id"],
  ["sociality_post_media", "post_id"],
  ["sociality_post_media", "owner_id"],
  ["sociality_post_media", "media_type"],
  ["sociality_post_media", "mime_type"],
  ["sociality_post_media", "file_name"],
  ["sociality_post_media", "storage_provider"],
  ["sociality_post_media", "storage_key"],
  ["sociality_post_media", "etag"],
  ["sociality_post_media", "size_bytes"],
  ["sociality_post_media", "position"],
  ["sociality_post_media", "created_at"],
  ["sociality_user_identity_badges", "user_id"],
  ["sociality_user_identity_badges", "badge_key"],
  ["sociality_user_identity_badges", "granted_at"],
  ["sociality_user_identity_badges", "expires_at"],
  ["sociality_profile_field_privacy", "user_id"],
  ["sociality_profile_field_privacy", "field_key"],
  ["sociality_profile_field_privacy", "visibility"],
  ["sociality_reactions", "post_id"],
  ["sociality_reactions", "user_id"],
  ["sociality_reactions", "reaction"],
  ["sociality_reactions", "created_at"],
  ["sociality_comments", "post_id"],
  ["sociality_comments", "created_at"],
  ["sociality_follows", "follower_id"],
  ["sociality_follows", "following_id"],
  ["sociality_close_friends", "owner_id"],
  ["sociality_close_friends", "friend_id"],
];

const VIDEO_REQUIRED = [
  ["sociality_post_media", "processing_status"],
  ["sociality_post_media", "source_metadata"],
  ["sociality_post_media", "active_video_job_id"],
  ["sociality_video_jobs", "id"],
  ["sociality_video_jobs", "media_id"],
  ["sociality_video_jobs", "post_id"],
  ["sociality_video_jobs", "owner_id"],
  ["sociality_video_jobs", "requested_by"],
  ["sociality_video_jobs", "mode"],
  ["sociality_video_jobs", "status"],
  ["sociality_video_jobs", "stage"],
  ["sociality_video_jobs", "progress"],
  ["sociality_video_jobs", "max_attempts"],
  ["sociality_video_jobs", "created_at"],
  ["sociality_video_settings", "settings_key"],
  ["sociality_video_settings", "settings"],
  ["sociality_video_variants", "job_id"],
  ["sociality_video_variants", "media_id"],
  ["sociality_video_variants", "object_key"],
  ["sociality_video_variants", "size_bytes"],
  ["sociality_video_workers", "worker_id"],
  ["sociality_video_workers", "status"],
  ["sociality_video_workers", "last_seen_at"],
  ["sociality_admin_audit", "id"],
  ["sociality_admin_audit", "actor_role"],
  ["sociality_admin_audit", "action"],
  ["sociality_admin_audit", "created_at"],
];

/**
 * Fail before sending bytes when the connected Neon branch is missing the
 * publication schema. A successful S3 probe alone does not prove SQL readiness.
 */
export async function getSocialityPublicationSchemaStatus(client, { video = false } = {}) {
  const required = video ? [...PHOTO_REQUIRED, ...VIDEO_REQUIRED] : PHOTO_REQUIRED;
  const tables = [...new Set(required.map(([table]) => table))];
  const result = await client.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema='public' AND table_name=ANY($1::text[])`,
    [tables],
  );
  const present = new Set(result.rows.map((row) => `${row.table_name}.${row.column_name}`));
  const missing = required.map(([table, column]) => `${table}.${column}`).filter((name) => !present.has(name));
  return { ready: missing.length === 0, checked: required.length, missing };
}

export async function assertSocialityPublicationSchema(client, options = {}) {
  const status = await getSocialityPublicationSchemaStatus(client, options);
  if (!status.ready) {
    const error = new Error(
      `Le schéma Neon de publication est incomplet. Éléments manquants : ${status.missing.join(", ")}. Exécute la migration V56 fournie dans migrations/20261204_sociality_publication_repair_v56.sql, puis réessaie.`,
    );
    error.code = "SOCIALITY_PUBLICATION_SCHEMA_REQUIRED";
    error.status = 503;
    error.missingSchema = status.missing;
    throw error;
  }
  return status;
}
