import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import {
  findMissingPublicRelations,
  findMissingPublicColumns,
  postgresDiagnostic,
} from "../../../../lib/server/sociality-diagnostics.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AUTH_RELATIONS = [
  "sociality_sessions",
  "sociality_users",
  "sociality_user_identity_badges",
];

const AUTH_COLUMNS = {
  sociality_sessions: ["user_id", "token_hash", "expires_at"],
  sociality_users: [
    "id", "email", "username", "display_name", "avatar_url", "bio", "role", "status",
    "created_at", "account_type", "subscription_tier", "verification_status",
    "profile_banner_media_id", "profile_links", "profile_sections", "profile_customization",
  ],
  sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
};

const FEED_RELATIONS = [
  "sociality_users",
  "sociality_sessions",
  "sociality_posts",
  "sociality_post_media",
  "sociality_reactions",
  "sociality_comments",
  "sociality_follows",
  "sociality_close_friends",
  "sociality_user_identity_badges",
  "sociality_post_saves",
  "sociality_post_shares",
  "sociality_profile_field_privacy",
  "sociality_video_jobs",
];

const FEED_COLUMNS = {
  sociality_users: [
    "id", "email", "username", "display_name", "avatar_url", "bio", "role", "status",
    "created_at", "account_type", "subscription_tier", "verification_status",
    "profile_banner_media_id", "profile_links", "profile_sections", "profile_customization",
  ],
  sociality_sessions: ["user_id", "token_hash", "expires_at"],
  sociality_posts: [
    "id", "author_id", "content", "post_type", "visibility", "status", "created_at",
    "category", "hashtags", "mentions", "location", "download_allowed",
    "premium_no_watermark_allowed", "deleted_at",
  ],
  sociality_post_media: [
    "id", "post_id", "owner_id", "media_type", "mime_type", "file_name", "storage_provider",
    "storage_key", "size_bytes", "position", "created_at", "processing_status", "media_data",
  ],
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

function isAdmin(user) {
  const role = String(user?.role || "").toLowerCase().replace(/[\s-]+/g, "_");
  return ["admin", "semi_admin", "super_admin"].includes(role);
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      // Check the minimum auth schema before calling currentUser(), whose query
      // itself depends on these relations and columns.
      const authMissingRelations = await findMissingPublicRelations(client, AUTH_RELATIONS);
      if (authMissingRelations.length) {
        return json({
          ok: false,
          ready: false,
          database: "connected",
          code: "42P01",
          error: "Le schéma d'authentification SOCIALITY est incomplet.",
          missingRelations: authMissingRelations,
          missingColumns: [],
        }, 503);
      }

      const authMissingColumns = await findMissingPublicColumns(client, AUTH_COLUMNS);
      if (authMissingColumns.length) {
        return json({
          ok: false,
          ready: false,
          database: "connected",
          code: "42703",
          error: "Des colonnes nécessaires à l'authentification sont absentes.",
          missingRelations: [],
          missingColumns: authMissingColumns,
        }, 503);
      }

      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, ready: false, error: "Connexion requise." }, 401);
      if (!isAdmin(user)) {
        return json({ ok: false, ready: false, error: "Diagnostic réservé à l'administration SOCIALITY." }, 403);
      }

      const missingRelations = await findMissingPublicRelations(client, FEED_RELATIONS);
      const missingColumns = await findMissingPublicColumns(client, FEED_COLUMNS);
      const ready = missingRelations.length === 0 && missingColumns.length === 0;

      return json({
        ok: ready,
        ready,
        database: "connected",
        schema: {
          ready,
          missingRelations,
          missingColumns,
        },
        features: {
          homeFeed: ready,
          reels: ready,
          mediaReferenceLookup: ready,
          refreshAndPagination: ready,
        },
        checkedAt: new Date().toISOString(),
      }, ready ? 200 : 503);
    });
  } catch (error) {
    const diagnostic = postgresDiagnostic(error);
    console.error("SOCIALITY_FEED_HEALTH_FAILED", diagnostic);
    return json({
      ok: false,
      ready: false,
      database: "unavailable",
      error: "Le diagnostic du fil est momentanément indisponible.",
      diagnostic,
    }, 503);
  }
}
