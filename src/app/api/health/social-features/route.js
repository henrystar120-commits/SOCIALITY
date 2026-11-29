import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUIRED_TABLES = [
  "sociality_users",
  "sociality_posts",
  "sociality_reactions",
  "sociality_comments",
  "sociality_follows",
  "sociality_user_media",
  "sociality_profile_media",
  "sociality_stories",
  "sociality_story_media",
  "sociality_story_views",
  "sociality_close_friends",
  "sociality_story_responses",
  "sociality_story_highlights",
  "sociality_story_audio",
  "sociality_discover_hidden_posts",
  "sociality_schema_migrations",
];

const REQUIRED_COLUMNS = [
  ["sociality_users", "id"],
  ["sociality_users", "username"],
  ["sociality_users", "display_name"],
  ["sociality_users", "avatar_url"],
  ["sociality_users", "bio"],
  ["sociality_users", "role"],
  ["sociality_users", "status"],
  ["sociality_users", "created_at"],
  ["sociality_users", "appearance_preferences"],
  ["sociality_users", "appearance_revision"],
  ["sociality_users", "appearance_updated_at"],
  ["sociality_users", "profile_customization"],
  ["sociality_users", "profile_banner_media_id"],
  ["sociality_users", "profile_links"],
  ["sociality_users", "profile_sections"],
  ["sociality_posts", "id"],
  ["sociality_posts", "author_id"],
  ["sociality_posts", "content"],
  ["sociality_posts", "post_type"],
  ["sociality_posts", "visibility"],
  ["sociality_posts", "status"],
  ["sociality_posts", "created_at"],
  ["sociality_reactions", "post_id"],
  ["sociality_reactions", "user_id"],
  ["sociality_reactions", "reaction"],
  ["sociality_comments", "post_id"],
  ["sociality_follows", "follower_id"],
  ["sociality_follows", "following_id"],
  ["sociality_user_media", "owner_id"],
  ["sociality_user_media", "mime_type"],
  ["sociality_user_media", "media_data"],
  ["sociality_user_media", "size_bytes"],
  ["sociality_profile_media", "owner_id"],
  ["sociality_profile_media", "kind"],
  ["sociality_profile_media", "mime_type"],
  ["sociality_profile_media", "media_data"],
  ["sociality_profile_media", "size_bytes"],
  ["sociality_stories", "id"],
  ["sociality_stories", "author_id"],
  ["sociality_stories", "content"],
  ["sociality_stories", "created_at"],
  ["sociality_stories", "expires_at"],
  ["sociality_stories", "media_id"],
  ["sociality_stories", "media_type"],
  ["sociality_stories", "audience"],
  ["sociality_stories", "appearance"],
  ["sociality_stories", "interactive"],
  ["sociality_stories", "audio_id"],
  ["sociality_story_media", "owner_id"],
  ["sociality_story_media", "mime_type"],
  ["sociality_story_media", "media_data"],
  ["sociality_story_media", "size_bytes"],
  ["sociality_story_views", "story_id"],
  ["sociality_story_views", "viewer_id"],
  ["sociality_close_friends", "owner_id"],
  ["sociality_close_friends", "friend_id"],
  ["sociality_story_responses", "story_id"],
  ["sociality_story_responses", "user_id"],
  ["sociality_story_responses", "response"],
  ["sociality_story_highlights", "id"],
  ["sociality_story_highlights", "owner_id"],
  ["sociality_story_highlights", "story_id"],
  ["sociality_story_audio", "story_id"],
  ["sociality_story_audio", "owner_id"],
  ["sociality_story_audio", "audio_data"],
  ["sociality_discover_hidden_posts", "user_id"],
  ["sociality_discover_hidden_posts", "post_id"],
];

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) {
        return json({ ok: false, error: "Connexion requise pour vérifier les modules de ton compte." }, 401);
      }

      const databaseResult = await client.query(
        `SELECT current_database() AS database,
                current_schema() AS schema,
                current_setting('search_path') AS search_path`,
      );

      const tableResult = await client.query(
        `SELECT table_name
           FROM information_schema.tables
          WHERE table_schema = current_schema()
            AND table_name = ANY($1::text[])`,
        [REQUIRED_TABLES],
      );

      const columnResult = await client.query(
        `SELECT table_name, column_name
           FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND (table_name, column_name) IN (
              SELECT x.table_name, x.column_name
                FROM unnest($1::text[], $2::text[]) AS x(table_name, column_name)
            )`,
        [REQUIRED_COLUMNS.map((item) => item[0]), REQUIRED_COLUMNS.map((item) => item[1])],
      );

      const tables = new Set(tableResult.rows.map((row) => row.table_name));
      const columns = new Set(columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
      const missingTables = REQUIRED_TABLES.filter((name) => !tables.has(name));
      const missingColumns = REQUIRED_COLUMNS
        .map(([table, column]) => `${table}.${column}`)
        .filter((name) => !columns.has(name));

      let appliedMigrations = [];
      if (tables.has("sociality_schema_migrations")) {
        const migrationResult = await client.query(
          `SELECT version FROM sociality_schema_migrations WHERE version = ANY($1::text[])`,
          [["V35"]],
        );
        appliedMigrations = migrationResult.rows.map((row) => String(row.version));
      }
      const missingMigrations = appliedMigrations.includes("V35") ? [] : ["V35"];
      const missingDiscoverTables = ["sociality_posts", "sociality_reactions", "sociality_comments", "sociality_follows"]
        .filter((name) => !tables.has(name));
      const missingDiscoverColumns = missingColumns.filter((name) =>
        ["sociality_posts.", "sociality_reactions.", "sociality_comments.", "sociality_follows."].some((prefix) => name.startsWith(prefix))
      );

      const profileMediaReady = ["sociality_profile_media"].every((name) => tables.has(name)) &&
        ["profile_customization", "profile_banner_media_id", "profile_links", "profile_sections"]
          .every((name) => columns.has(`sociality_users.${name}`));
      const wallpaperMediaReady = tables.has("sociality_user_media") &&
        ["owner_id", "mime_type", "media_data", "size_bytes"].every((name) => columns.has(`sociality_user_media.${name}`));
      const storiesReady = [
        "sociality_stories", "sociality_story_media", "sociality_story_views",
        "sociality_close_friends", "sociality_story_responses",
        "sociality_story_highlights", "sociality_story_audio",
      ].every((name) => tables.has(name)) &&
        ["created_at", "expires_at", "media_id", "media_type", "audience", "appearance", "interactive", "audio_id"]
          .every((name) => columns.has(`sociality_stories.${name}`));
      const discoverReady = missingDiscoverTables.length === 0 &&
        missingDiscoverColumns.length === 0 &&
        tables.has("sociality_discover_hidden_posts");
      const migrationV35Ready = missingMigrations.length === 0;

      return json({
        ok: true,
        authenticated: true,
        database: databaseResult.rows[0] || null,
        schemaTables: {
          required: REQUIRED_TABLES.length,
          present: REQUIRED_TABLES.length - missingTables.length,
        },
        profileMedia: { ready: profileMediaReady },
        deepPersonalizationMedia: { ready: wallpaperMediaReady },
        stories: { ready: storiesReady },
        discover: { ready: discoverReady },
        migrationV35Ready,
        migrationV34Ready: migrationV35Ready,
        appliedMigrations,
        missingMigrations,
        missingTables,
        missingColumns,
        missingDiscoverTables,
        missingDiscoverColumns,
        nextStep: missingTables.length || missingColumns.length || missingMigrations.length
          ? "Exécute migrations/20261129_sociality_storage_integrity_v35.sql dans la base Neon reliée à cette application, puis relance ce diagnostic. Si des tables de base (posts, réactions, commentaires, abonnements) manquent encore, restaure d’abord leurs migrations historiques V1–V26."
          : "Les tables et colonnes requises sont présentes dans la base Neon actuellement connectée.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_FEATURE_HEALTH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({
      ok: false,
      error: "Diagnostic PostgreSQL indisponible. Vérifie la connexion Neon/Hyperdrive et le schéma sélectionné.",
      code: ["42P01", "42703", "3D000", "08000", "08003", "08006"].includes(error?.code) ? error.code : "DATABASE_UNAVAILABLE",
    }, 503);
  }
}
