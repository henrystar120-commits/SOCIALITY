import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { probeMediaBucket } from "../../../../lib/server/sociality-media.js";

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
  "sociality_post_media",
  "sociality_stories",
  "sociality_story_media",
  "sociality_story_views",
  "sociality_close_friends",
  "sociality_story_responses",
  "sociality_story_highlights",
  "sociality_story_audio",
  "sociality_discover_hidden_posts",
  "sociality_neon_migration_ledger",
  "sociality_user_identity_badges",
  "sociality_profile_field_privacy",
];

const REQUIRED_COLUMNS = [
  ["sociality_users", "id"],
  ["sociality_users", "username"],
  ["sociality_users", "avatar_url"],
  ["sociality_users", "status"],
  ["sociality_users", "is_private"],
  ["sociality_users", "account_type"],
  ["sociality_users", "subscription_tier"],
  ["sociality_users", "verification_status"],
  ["sociality_posts", "id"],
  ["sociality_posts", "author_id"],
  ["sociality_posts", "content"],
  ["sociality_posts", "visibility"],
  ["sociality_posts", "status"],
  ["sociality_posts", "created_at"],
  ["sociality_posts", "hashtags"],
  ["sociality_posts", "mentions"],
  ["sociality_posts", "category"],
  ["sociality_posts", "location"],
  ["sociality_posts", "post_type"],
  ["sociality_posts", "deleted_at"],
  ["sociality_reactions", "post_id"],
  ["sociality_reactions", "user_id"],
  ["sociality_reactions", "reaction"],
  ["sociality_reactions", "created_at"],
  ["sociality_comments", "id"],
  ["sociality_comments", "post_id"],
  ["sociality_comments", "author_id"],
  ["sociality_comments", "content"],
  ["sociality_comments", "created_at"],
  ["sociality_comments", "parent_comment_id"],
  ["sociality_follows", "follower_id"],
  ["sociality_follows", "following_id"],
  ["sociality_profile_field_privacy", "user_id"],
  ["sociality_profile_field_privacy", "field_key"],
  ["sociality_profile_field_privacy", "visibility"],
  ["sociality_user_identity_badges", "user_id"],
  ["sociality_user_identity_badges", "badge_key"],
  ["sociality_user_identity_badges", "granted_at"],
  ["sociality_user_identity_badges", "expires_at"],
  ["sociality_user_media", "id"],
  ["sociality_user_media", "owner_id"],
  ["sociality_user_media", "mime_type"],
  ["sociality_user_media", "media_data"],
  ["sociality_user_media", "size_bytes"],
  ["sociality_user_media", "created_at"],
  ["sociality_user_media", "storage_provider"],
  ["sociality_user_media", "storage_key"],
  ["sociality_user_media", "etag"],
  ["sociality_profile_media", "id"],
  ["sociality_profile_media", "owner_id"],
  ["sociality_profile_media", "kind"],
  ["sociality_profile_media", "mime_type"],
  ["sociality_profile_media", "media_data"],
  ["sociality_profile_media", "size_bytes"],
  ["sociality_profile_media", "created_at"],
  ["sociality_profile_media", "storage_provider"],
  ["sociality_profile_media", "storage_key"],
  ["sociality_profile_media", "etag"],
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
  ["sociality_stories", "id"],
  ["sociality_stories", "author_id"],
  ["sociality_stories", "content"],
  ["sociality_stories", "created_at"],
  ["sociality_stories", "expires_at"],
  ["sociality_stories", "media_id"],
  ["sociality_stories", "media_type"],
  ["sociality_stories", "audio_id"],
  ["sociality_stories", "audience"],
  ["sociality_stories", "appearance"],
  ["sociality_stories", "interactive"],
  ["sociality_story_media", "id"],
  ["sociality_story_media", "owner_id"],
  ["sociality_story_media", "mime_type"],
  ["sociality_story_media", "media_data"],
  ["sociality_story_media", "size_bytes"],
  ["sociality_story_media", "created_at"],
  ["sociality_story_media", "storage_provider"],
  ["sociality_story_media", "storage_key"],
  ["sociality_story_media", "etag"],
  ["sociality_story_audio", "id"],
  ["sociality_story_audio", "story_id"],
  ["sociality_story_audio", "owner_id"],
  ["sociality_story_audio", "mime_type"],
  ["sociality_story_audio", "audio_data"],
  ["sociality_story_audio", "size_bytes"],
  ["sociality_story_audio", "created_at"],
  ["sociality_story_audio", "storage_provider"],
  ["sociality_story_audio", "storage_key"],
  ["sociality_story_audio", "etag"],
  ["sociality_story_views", "story_id"],
  ["sociality_story_views", "viewer_id"],
  ["sociality_story_views", "viewed_at"],
  ["sociality_close_friends", "owner_id"],
  ["sociality_close_friends", "friend_id"],
  ["sociality_close_friends", "created_at"],
  ["sociality_story_responses", "story_id"],
  ["sociality_story_responses", "user_id"],
  ["sociality_story_responses", "response"],
  ["sociality_story_responses", "created_at"],
  ["sociality_story_responses", "updated_at"],
  ["sociality_story_highlights", "id"],
  ["sociality_story_highlights", "owner_id"],
  ["sociality_story_highlights", "story_id"],
  ["sociality_story_highlights", "title"],
  ["sociality_story_highlights", "created_at"],
  ["sociality_discover_hidden_posts", "user_id"],
  ["sociality_discover_hidden_posts", "post_id"],
  ["sociality_discover_hidden_posts", "created_at"],
];

const V35_MIGRATION = "V35_CONSOLIDATED";
const V38_MIGRATION = "V38_NEON_OBJECT_STORAGE";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const role = String(user.role || "").toLowerCase().replace(/[\s-]+/g, "_");
      if (!["admin", "semi_admin", "super_admin"].includes(role)) {
        return json({ ok: false, error: "Diagnostic réservé à l'administration SOCIALITY." }, 403);
      }

      const databaseResult = await client.query(`
        SELECT current_database() AS database,
               current_schema() AS schema,
               current_setting('search_path') AS search_path
      `);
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
        [REQUIRED_COLUMNS.map(([table]) => table), REQUIRED_COLUMNS.map(([, column]) => column)],
      );

      const tables = new Set(tableResult.rows.map((row) => row.table_name));
      const columns = new Set(columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
      const missingTables = REQUIRED_TABLES.filter((name) => !tables.has(name));
      const missingColumns = REQUIRED_COLUMNS
        .map(([table, column]) => `${table}.${column}`)
        .filter((key) => !columns.has(key));

      let appliedMigrations = [];
      if (tables.has("sociality_neon_migration_ledger")) {
        const applied = await client.query(
          `SELECT migration_key, description, applied_at
             FROM public.sociality_neon_migration_ledger
            WHERE migration_key = ANY($1::text[])
            ORDER BY applied_at ASC`,
          [[V35_MIGRATION, V38_MIGRATION]],
        );
        appliedMigrations = applied.rows;
      }

      const migrationKeys = new Set(appliedMigrations.map((row) => row.migration_key));
      const migrationV35 = migrationKeys.has(V35_MIGRATION);
      const migrationV38 = migrationKeys.has(V38_MIGRATION);
      const discoverTables = ["sociality_posts", "sociality_reactions", "sociality_comments", "sociality_follows", "sociality_discover_hidden_posts", "sociality_profile_field_privacy", "sociality_user_identity_badges"];
      const discoverMissingTables = discoverTables.filter((name) => !tables.has(name));
      const discoverRequiredKeys = REQUIRED_COLUMNS
        .filter(([table]) => discoverTables.includes(table))
        .map(([table, column]) => `${table}.${column}`);
      const discoverMissingColumns = discoverRequiredKeys.filter((key) => !columns.has(key));
      const discoverReady = discoverMissingTables.length === 0 && discoverMissingColumns.length === 0;
      const schemaReady = missingTables.length === 0 && missingColumns.length === 0 && migrationV35 && migrationV38;
      const objectStorage = await probeMediaBucket();
      const database = databaseResult.rows[0] || null;
      const ready = schemaReady && objectStorage.ready === true;
      const bucket = process.env.NEON_STORAGE_BUCKET || "uploads";

      const nextStep = ready
        ? "Neon PostgreSQL et Neon Object Storage répondent au test réel d'écriture, de lecture et de suppression. Les tests de médias SOCIALITY peuvent commencer."
        : !migrationV35
          ? "La migration consolidée V35 n'est pas enregistrée dans le registre Neon."
          : !discoverReady
            ? `Discover est incomplet. Tables manquantes : ${discoverMissingTables.join(", ") || "aucune"}. Colonnes manquantes : ${discoverMissingColumns.join(", ") || "aucune"}.`
            : !schemaReady
              ? `Schéma V38 incomplet. Migration V38 présente : ${migrationV38}. Tables manquantes : ${missingTables.join(", ") || "aucune"}. Colonnes manquantes : ${missingColumns.join(", ") || "aucune"}.`
              : `Le schéma est prêt, mais le test Neon Object Storage a échoué. Vérifie AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION, NEON_STORAGE_BUCKET et les droits du bucket ${bucket}.`;

      return json({
        ok: ready,
        database: { connected: true, ...database },
        schema: {
          ready: schemaReady,
          tablesPresent: REQUIRED_TABLES.length - missingTables.length,
          tablesRequired: REQUIRED_TABLES.length,
          missingTables,
          missingColumns,
        },
        migrations: { V35: migrationV35, V38: migrationV38, applied: appliedMigrations },
        discover: { schemaReady: discoverReady, missingTables: discoverMissingTables, missingColumns: discoverMissingColumns },
        objectStorage: { provider: "Neon Object Storage", bucket, ...objectStorage },
        profileMedia: {
          schemaReady: tables.has("sociality_profile_media") && missingColumns.every((v) => !v.startsWith("sociality_profile_media.")),
          ready: schemaReady && objectStorage.ready === true,
        },
        postMedia: {
          schemaReady: tables.has("sociality_post_media") && missingColumns.every((v) => !v.startsWith("sociality_post_media.")),
          ready: schemaReady && objectStorage.ready === true,
        },
        stories: {
          schemaReady: tables.has("sociality_stories") && tables.has("sociality_story_media") && tables.has("sociality_story_audio"),
          ready: schemaReady && objectStorage.ready === true,
        },
        nextStep,
      }, ready ? 200 : 503);
    });
  } catch (error) {
    const code = error?.code || "DATABASE_UNAVAILABLE";
    console.error("SOCIALITY_FEATURE_HEALTH_FAILED", { code });
    return json({
      ok: false,
      database: { connected: false },
      schema: { ready: false },
      objectStorage: { provider: "Neon Object Storage", ready: false },
      error: error?.code === "DATABASE_URL_NOT_CONFIGURED"
        ? "DATABASE_URL manquante dans les variables serveur Vercel."
        : "Diagnostic indisponible : vérifie la connexion PostgreSQL Neon et les variables du stockage.",
      code,
    }, 503);
  }
}
