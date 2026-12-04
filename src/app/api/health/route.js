import { db, json } from "../../../lib/server/sociality.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(`
        SELECT current_database() AS database,
               to_regclass('public.sociality_users') AS users_table,
               to_regclass('public.sociality_posts') AS posts_table,
               to_regclass('public.sociality_stories') AS stories_table,
               to_regclass('public.sociality_media_assets') AS media_table,
               to_regclass('public.sociality_post_media') AS post_media_table,
               to_regclass('public.sociality_video_jobs') AS video_jobs_table,
               to_regclass('public.sociality_video_variants') AS video_variants_table,
               to_regclass('public.sociality_video_workers') AS video_workers_table,
               to_regclass('public.sociality_video_settings') AS video_settings_table,
               to_regclass('public.sociality_admin_audit') AS admin_audit_table,
               to_regclass('public.sociality_beta_feedback') AS beta_feedback_table,
               to_regclass('public.sociality_user_identity_badges') AS identity_badges_table,
               to_regclass('public.sociality_sessions') AS sessions_table,
               to_regclass('public.sociality_close_friends') AS close_friends_table,
               to_regclass('public.sociality_post_saves') AS post_saves_table,
               to_regclass('public.sociality_post_shares') AS post_shares_table,
               to_regclass('public.sociality_profile_field_privacy') AS profile_privacy_table
      `);
      const row = result.rows[0];
      const tables = {
        users: Boolean(row.users_table),
        posts: Boolean(row.posts_table),
        stories: Boolean(row.stories_table),
        media: Boolean(row.media_table),
        postMedia: Boolean(row.post_media_table),
        videoJobs: Boolean(row.video_jobs_table),
        videoVariants: Boolean(row.video_variants_table),
        videoWorkers: Boolean(row.video_workers_table),
        videoSettings: Boolean(row.video_settings_table),
        adminAudit: Boolean(row.admin_audit_table),
        betaFeedback: Boolean(row.beta_feedback_table),
        identityBadges: Boolean(row.identity_badges_table),
        sessions: Boolean(row.sessions_table),
        closeFriends: Boolean(row.close_friends_table),
        postSaves: Boolean(row.post_saves_table),
        postShares: Boolean(row.post_shares_table),
        profilePrivacy: Boolean(row.profile_privacy_table),
      };
      let videoWorkerSeenRecently = false;
      if (tables.videoWorkers) {
        const worker = await client.query(`SELECT EXISTS(
          SELECT 1 FROM public.sociality_video_workers
           WHERE last_seen_at > NOW() - INTERVAL '2 minutes'
             AND status IN ('idle','processing')
        ) AS connected`);
        videoWorkerSeenRecently = worker.rows[0]?.connected === true;
      }
      return json({
        ok: true,
        database: "connected",
        databaseName: row.database,
        tables: {
          users: tables.users,
          posts: tables.posts,
          stories: tables.stories,
          media: tables.media,
        },
        readiness: {
          videoEngineSchema: tables.postMedia && tables.videoJobs && tables.videoVariants && tables.videoWorkers && tables.videoSettings && tables.adminAudit,
          feedSchema: tables.posts && tables.postMedia && tables.sessions && tables.closeFriends && tables.postSaves && tables.postShares && tables.profilePrivacy && tables.identityBadges,
          betaCenterSchema: tables.betaFeedback,
          identitySchema: tables.identityBadges,
          videoWorkerSeenRecently,
          note: "La présence du schéma et un heartbeat récent sont des indicateurs techniques, pas un test complet de lecture ou de traitement vidéo.",
        },
        optionalTables: tables,
      });
    });
  } catch (error) {
    console.error("SOCIALITY_HEALTH_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 250),
    });
    return json({ ok: false, database: "unavailable" }, 503);
  }
}
