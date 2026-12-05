import { db, json } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUIRED_TABLES = [
  "sociality_users",
  "sociality_sessions",
  "sociality_posts",
  "sociality_reactions",
  "sociality_comments",
  "sociality_follows",
  "sociality_discover_hidden_posts",
  "sociality_profile_field_privacy",
  "sociality_user_identity_badges",
  "sociality_stories",
  "sociality_neon_migration_ledger",
];

const REQUIRED_COLUMNS = [
  ["sociality_users", "id"], ["sociality_users", "username"], ["sociality_users", "password_hash"],
  ["sociality_users", "display_name"], ["sociality_users", "avatar_url"],
  ["sociality_users", "bio"], ["sociality_users", "role"],
  ["sociality_users", "status"], ["sociality_users", "created_at"],
  ["sociality_users", "account_type"], ["sociality_users", "subscription_tier"],
  ["sociality_users", "verification_status"], ["sociality_users", "is_private"],
  ["sociality_sessions", "id"], ["sociality_sessions", "user_id"],
  ["sociality_sessions", "token_hash"], ["sociality_sessions", "expires_at"],
  ["sociality_posts", "id"], ["sociality_posts", "author_id"],
  ["sociality_posts", "content"], ["sociality_posts", "post_type"],
  ["sociality_posts", "visibility"], ["sociality_posts", "status"],
  ["sociality_posts", "deleted_at"], ["sociality_posts", "created_at"],
  ["sociality_posts", "category"], ["sociality_posts", "hashtags"],
  ["sociality_posts", "mentions"], ["sociality_posts", "location"],
  ["sociality_reactions", "post_id"], ["sociality_reactions", "user_id"],
  ["sociality_reactions", "reaction"], ["sociality_reactions", "created_at"],
  ["sociality_comments", "id"], ["sociality_comments", "post_id"],
  ["sociality_comments", "author_id"], ["sociality_comments", "content"],
  ["sociality_comments", "created_at"], ["sociality_comments", "parent_comment_id"],
  ["sociality_follows", "follower_id"], ["sociality_follows", "following_id"],
  ["sociality_discover_hidden_posts", "user_id"],
  ["sociality_discover_hidden_posts", "post_id"],
  ["sociality_profile_field_privacy", "user_id"],
  ["sociality_profile_field_privacy", "field_key"],
  ["sociality_profile_field_privacy", "visibility"],
  ["sociality_user_identity_badges", "user_id"],
  ["sociality_user_identity_badges", "badge_key"],
  ["sociality_user_identity_badges", "granted_at"],
  ["sociality_user_identity_badges", "expires_at"],
  ["sociality_stories", "id"], ["sociality_stories", "author_id"],
  ["sociality_stories", "content"], ["sociality_stories", "created_at"],
  ["sociality_stories", "expires_at"], ["sociality_stories", "media_id"],
  ["sociality_stories", "media_type"], ["sociality_stories", "audience"],
  ["sociality_stories", "appearance"], ["sociality_stories", "interactive"],
  ["sociality_stories", "audio_id"],
];

function hasAll(set, entries) {
  return entries.every(([table, column]) => set.has(`${table}.${column}`));
}

export async function GET() {
  try {
    return await db(async (client) => {
      const identityResult = await client.query(`
        SELECT current_database() AS database,
               current_schema() AS schema,
               current_setting('transaction_read_only') AS read_only
      `);
      const identity = identityResult.rows[0] || {};
      const tableResult = await client.query(
        `SELECT table_name
           FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = ANY($1::text[])`,
        [REQUIRED_TABLES],
      );
      const columnResult = await client.query(
        `SELECT table_name, column_name
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND (table_name, column_name) IN (
              SELECT x.table_name, x.column_name
                FROM unnest($1::text[], $2::text[]) AS x(table_name, column_name)
            )`,
        [REQUIRED_COLUMNS.map(([table]) => table), REQUIRED_COLUMNS.map(([, column]) => column)],
      );
      const tables = new Set(tableResult.rows.map((row) => row.table_name));
      const columns = new Set(columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
      const missingTables = REQUIRED_TABLES.filter((table) => !tables.has(table));
      const missingColumns = REQUIRED_COLUMNS
        .map(([table, column]) => `${table}.${column}`)
        .filter((key) => !columns.has(key));

      let ledgerRows = [];
      if (tables.has("sociality_neon_migration_ledger")) {
        const result = await client.query(
          `SELECT migration_key, applied_at
             FROM public.sociality_neon_migration_ledger
            WHERE migration_key = ANY($1::text[])`,
          [["V35_CONSOLIDATED", "V38_NEON_OBJECT_STORAGE"]],
        );
        ledgerRows = result.rows;
      }

      // Older V35 builds wrote into sociality_schema_migrations. Read it only
      // when its version column is textual; some installations have INTEGER.
      let legacyV35 = false;
      if (tables.has("sociality_schema_migrations")) {
        const typeResult = await client.query(
          `SELECT data_type FROM information_schema.columns
            WHERE table_schema='public' AND table_name='sociality_schema_migrations'
              AND column_name='version' LIMIT 1`,
        );
        const dataType = typeResult.rows[0]?.data_type;
        if (["text", "character varying", "character"].includes(dataType)) {
          const legacy = await client.query(
            `SELECT 1 FROM public.sociality_schema_migrations WHERE version='V35' LIMIT 1`,
          );
          legacyV35 = legacy.rowCount > 0;
        }
      }

      const migrationKeys = new Set(ledgerRows.map((row) => row.migration_key));
      const v35Applied = migrationKeys.has("V35_CONSOLIDATED") || legacyV35;
      const v38Applied = migrationKeys.has("V38_NEON_OBJECT_STORAGE");
      const authColumns = [
        ["sociality_users", "id"], ["sociality_users", "username"],
        ["sociality_users", "password_hash"], ["sociality_users", "role"],
        ["sociality_users", "status"], ["sociality_sessions", "id"],
        ["sociality_sessions", "user_id"], ["sociality_sessions", "token_hash"],
        ["sociality_sessions", "expires_at"],
      ];
      const authMissingTables = ["sociality_users", "sociality_sessions"].filter((table) => !tables.has(table));
      const authMissingColumns = authColumns
        .map(([table, column]) => `${table}.${column}`)
        .filter((key) => !columns.has(key));
      const authReady = authMissingTables.length === 0 && authMissingColumns.length === 0;
      const discoverTables = [
        "sociality_users", "sociality_posts", "sociality_reactions", "sociality_comments",
        "sociality_follows", "sociality_discover_hidden_posts", "sociality_profile_field_privacy",
        "sociality_user_identity_badges",
      ];
      // Check only the columns actually used by the Discover endpoint.
      // This avoids declaring Discover broken because an unrelated profile
      // feature (for example threaded-comment metadata) is not migrated yet.
      const discoverColumns = [
        ["sociality_users", "id"], ["sociality_users", "username"],
        ["sociality_users", "display_name"], ["sociality_users", "avatar_url"],
        ["sociality_users", "bio"], ["sociality_users", "role"],
        ["sociality_users", "status"], ["sociality_users", "account_type"],
        ["sociality_users", "subscription_tier"], ["sociality_users", "verification_status"],
        ["sociality_users", "is_private"], ["sociality_users", "created_at"],
        ["sociality_posts", "id"], ["sociality_posts", "author_id"],
        ["sociality_posts", "content"], ["sociality_posts", "post_type"],
        ["sociality_posts", "visibility"], ["sociality_posts", "status"],
        ["sociality_posts", "deleted_at"], ["sociality_posts", "created_at"],
        ["sociality_reactions", "post_id"], ["sociality_reactions", "user_id"],
        ["sociality_reactions", "reaction"], ["sociality_reactions", "created_at"],
        ["sociality_comments", "post_id"],
        ["sociality_follows", "follower_id"], ["sociality_follows", "following_id"],
        ["sociality_discover_hidden_posts", "user_id"], ["sociality_discover_hidden_posts", "post_id"],
        ["sociality_profile_field_privacy", "user_id"], ["sociality_profile_field_privacy", "field_key"],
        ["sociality_profile_field_privacy", "visibility"],
        ["sociality_user_identity_badges", "user_id"], ["sociality_user_identity_badges", "badge_key"],
        ["sociality_user_identity_badges", "granted_at"], ["sociality_user_identity_badges", "expires_at"],
      ];
      const discoverMissingTables = discoverTables.filter((table) => !tables.has(table));
      const discoverMissingColumns = discoverColumns
        .map(([table, column]) => `${table}.${column}`)
        .filter((key) => !columns.has(key));
      const discoverReady = discoverMissingTables.length === 0 && discoverMissingColumns.length === 0;
      const storiesColumns = REQUIRED_COLUMNS.filter(([table]) => table === "sociality_stories");
      const storiesReady = tables.has("sociality_stories") && hasAll(columns, storiesColumns);

      return json({
        ok: true,
        database: {
          connected: true,
          name: identity.database || null,
          schema: identity.schema || null,
          readOnly: identity.read_only === "on",
        },
        migrations: { V35: v35Applied, V38: v38Applied },
        authentication: {
          ready: authReady,
          missingTables: authMissingTables,
          missingColumns: authMissingColumns,
        },
        discover: {
          ready: discoverReady,
          missingTables: discoverMissingTables,
          missingColumns: discoverMissingColumns,
          baseTables: {
            posts: tables.has("sociality_posts"),
            reactions: tables.has("sociality_reactions"),
            comments: tables.has("sociality_comments"),
            follows: tables.has("sociality_follows"),
          },
        },
        stories: { ready: storiesReady },
        schema: { missingTables, missingColumns },
        nextStep: !v35Applied
          ? "V35 n'est pas enregistré comme appliqué. Exécute migrations/20261129_sociality_storage_integrity_v35.sql sur la même branche Neon que Vercel."
          : !authReady
            ? "V35 est enregistré, mais le schéma de session reste incomplet. Consulte authentication.missingTables et authentication.missingColumns."
            : !discoverReady
              ? "V35 est enregistré, mais Discover dépend aussi des tables métier Posts/Réactions/Commentaires/Abonnements et des colonnes listées. V35 ne crée pas ces tables de base."
              : "Les tables et colonnes de base pour l'authentification et Discover sont présentes.",
      }, 200);
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    console.error("SOCIALITY_SCHEMA_HEALTH_FAILED", { code });
    return json({
      ok: false,
      database: { connected: false },
      error: error?.code === "DATABASE_URL_NOT_CONFIGURED"
        ? "DATABASE_URL est absente des variables serveur."
        : "La base Neon ne répond pas. Vérifie la connexion serveur et DATABASE_URL.",
      diagnostic: code,
    }, 503);
  }
}
