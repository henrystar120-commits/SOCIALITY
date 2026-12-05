import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const verifyOnly = process.argv.includes("--verify-only");
const confirmation = "APPLIQUER-SOCIALITY-V35";
const migrationKey = "V35_CONSOLIDATED";

function requiredConnectionString() {
  const value = [
    process.env.DATABASE_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.NEON_DATABASE_URL,
    process.env.POSTGRES_URL,
  ].find((item) => typeof item === "string" && item.trim());
  if (!value) {
    throw new Error("Aucune chaîne Neon trouvée. Ajoute DATABASE_URL dans .env.local à la racine du projet, sans la partager dans la conversation.");
  }
  return value.trim();
}

async function confirmProductionTarget(target) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("\nCIBLE POSTGRESQL CONNECTÉE");
    console.log(`Base : ${target.database}`);
    console.log(`Schéma : ${target.schema}`);
    console.log(`Utilisateur SQL : ${target.username}`);
    console.log(`Version PostgreSQL : ${target.server_version}`);
    console.log(`Lecture seule : ${target.read_only}`);
    console.log("Vérifie dans Neon que cette chaîne correspond bien au projet et à la branche utilisés par Vercel Production.");
    const answer = (await rl.question(`Pour appliquer la migration additive V35, tape exactement ${confirmation} : `)).trim();
    return answer === confirmation;
  } finally {
    rl.close();
  }
}

const TABLES = [
  "sociality_users", "sociality_sessions", "sociality_stories",
  "sociality_posts", "sociality_reactions", "sociality_comments", "sociality_follows",
  "sociality_discover_hidden_posts", "sociality_profile_field_privacy", "sociality_user_identity_badges",
  "sociality_user_media", "sociality_profile_media", "sociality_story_media", "sociality_story_views",
  "sociality_close_friends", "sociality_story_responses", "sociality_story_highlights", "sociality_story_audio",
  "sociality_post_media", "sociality_neon_migration_ledger",
];

const COLUMNS = [
  ["sociality_users", "id"], ["sociality_users", "username"], ["sociality_users", "password_hash"], ["sociality_users", "display_name"],
  ["sociality_users", "avatar_url"], ["sociality_users", "bio"], ["sociality_users", "role"],
  ["sociality_users", "status"], ["sociality_users", "created_at"], ["sociality_users", "account_type"],
  ["sociality_users", "subscription_tier"], ["sociality_users", "verification_status"], ["sociality_users", "is_private"],
  ["sociality_sessions", "id"], ["sociality_sessions", "user_id"], ["sociality_sessions", "token_hash"], ["sociality_sessions", "expires_at"],
  ["sociality_posts", "id"], ["sociality_posts", "author_id"], ["sociality_posts", "content"],
  ["sociality_posts", "post_type"], ["sociality_posts", "visibility"], ["sociality_posts", "status"],
  ["sociality_posts", "deleted_at"], ["sociality_posts", "created_at"],
  ["sociality_reactions", "post_id"], ["sociality_reactions", "user_id"], ["sociality_reactions", "reaction"], ["sociality_reactions", "created_at"],
  ["sociality_comments", "id"], ["sociality_comments", "post_id"], ["sociality_comments", "author_id"],
  ["sociality_comments", "content"], ["sociality_comments", "created_at"],
  ["sociality_follows", "follower_id"], ["sociality_follows", "following_id"],
  ["sociality_discover_hidden_posts", "user_id"], ["sociality_discover_hidden_posts", "post_id"],
  ["sociality_profile_field_privacy", "user_id"], ["sociality_profile_field_privacy", "field_key"], ["sociality_profile_field_privacy", "visibility"],
  ["sociality_user_identity_badges", "user_id"], ["sociality_user_identity_badges", "badge_key"],
  ["sociality_stories", "id"], ["sociality_stories", "author_id"], ["sociality_stories", "created_at"], ["sociality_stories", "expires_at"],
];

async function inspectSchema(client) {
  const tablesResult = await client.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema='public' AND table_name=ANY($1::text[])`,
    [TABLES],
  );
  const columnsResult = await client.query(
    `SELECT table_name,column_name FROM information_schema.columns
      WHERE table_schema='public'
        AND (table_name,column_name) IN (
          SELECT x.table_name,x.column_name FROM unnest($1::text[],$2::text[]) AS x(table_name,column_name)
        )`,
    [COLUMNS.map(([table]) => table), COLUMNS.map(([, column]) => column)],
  );
  const presentTables = new Set(tablesResult.rows.map((row) => row.table_name));
  const presentColumns = new Set(columnsResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
  const missingTables = TABLES.filter((table) => !presentTables.has(table));
  const missingColumns = COLUMNS
    .map(([table, column]) => `${table}.${column}`)
    .filter((key) => !presentColumns.has(key));

  const ledgerExists = presentTables.has("sociality_neon_migration_ledger");
  let v35Applied = false;
  if (ledgerExists) {
    const marker = await client.query(
      `SELECT 1 FROM public.sociality_neon_migration_ledger WHERE migration_key=$1 LIMIT 1`,
      [migrationKey],
    );
    v35Applied = marker.rowCount > 0;
  }

  const core = {
    Posts: presentTables.has("sociality_posts"),
    Reactions: presentTables.has("sociality_reactions"),
    Commentaires: presentTables.has("sociality_comments"),
    Abonnements: presentTables.has("sociality_follows"),
  };
  const coreRequiredColumns = [
    "sociality_posts.id", "sociality_posts.author_id", "sociality_posts.content",
    "sociality_posts.post_type", "sociality_posts.visibility", "sociality_posts.status",
    "sociality_posts.deleted_at", "sociality_posts.created_at",
    "sociality_reactions.post_id", "sociality_reactions.user_id",
    "sociality_reactions.reaction", "sociality_reactions.created_at",
    "sociality_comments.id", "sociality_comments.post_id", "sociality_comments.author_id",
    "sociality_comments.content", "sociality_comments.created_at",
    "sociality_follows.follower_id", "sociality_follows.following_id",
  ];
  const coreMissingColumns = coreRequiredColumns.filter((key) => !presentColumns.has(key));
  const coreReady = Object.values(core).every(Boolean) && coreMissingColumns.length === 0;
  const authRequired = [
    "sociality_users.id", "sociality_users.username", "sociality_users.password_hash", "sociality_users.status",
    "sociality_sessions.id", "sociality_sessions.user_id", "sociality_sessions.token_hash", "sociality_sessions.expires_at",
  ];
  const authMissing = authRequired.filter((key) => !presentColumns.has(key));

  return { presentTables, missingTables, missingColumns, v35Applied, core, coreReady, coreMissingColumns, authMissing };
}

let client;
let connected = false;
try {
  client = new pg.Client({
    connectionString: requiredConnectionString(),
    ssl: true,
    connectionTimeoutMillis: 15000,
    statement_timeout: 120000,
    application_name: "sociality-v35-repair-and-audit",
  });
  await client.connect();
  connected = true;
  const identityResult = await client.query(`
    SELECT current_database() AS database,
           current_schema() AS schema,
           current_user AS username,
           current_setting('transaction_read_only') AS read_only,
           current_setting('server_version') AS server_version
  `);
  const target = identityResult.rows[0];
  if (target.schema !== "public") throw new Error(`Schéma inattendu : ${target.schema}. V35 doit être exécutée dans public.`);
  if (!verifyOnly && target.read_only !== "off") throw new Error("La connexion Neon est en lecture seule. Aucune migration exécutée.");

  const prerequisite = await client.query(`
    SELECT to_regclass('public.sociality_users') IS NOT NULL AS users,
           to_regclass('public.sociality_stories') IS NOT NULL AS stories
  `);
  if (!prerequisite.rows[0]?.users || !prerequisite.rows[0]?.stories) {
    throw new Error("Prérequis V35 manquants : sociality_users et sociality_stories doivent déjà exister. Les tables métier ne seront jamais fabriquées par ce script.");
  }

  let status = await inspectSchema(client);
  if (!verifyOnly && !status.v35Applied) {
    if (!(await confirmProductionTarget(target))) throw new Error("Confirmation non reçue. Neon n'a pas été modifié.");
    const migrationPath = path.join(root, "migrations", "20261129_sociality_storage_integrity_v35.sql");
    const sql = await fs.readFile(migrationPath, "utf8");
    console.log("\nApplication de la migration consolidée V35…");
    await client.query(sql);
    console.log("Migration V35 exécutée sans erreur PostgreSQL.");
    status = await inspectSchema(client);
  } else if (verifyOnly) {
    console.log("Mode vérification uniquement : aucune instruction de modification exécutée.");
  } else {
    console.log("Le marqueur V35_CONSOLIDATED est déjà présent : la migration n'est pas rejouée.");
  }

  const report = {
    target: { database: target.database, schema: target.schema, readOnly: target.read_only },
    migrationV35Applied: status.v35Applied,
    baseTables: status.core,
    baseTablesReady: status.coreReady,
    baseTableMissingColumns: status.coreMissingColumns,
    authenticationReady: status.authMissing.length === 0,
    authenticationMissing: status.authMissing,
    missingTables: status.missingTables,
    missingColumns: status.missingColumns,
  };
  console.log("\n=== RAPPORT NEON SOCIALITY ===");
  console.log(JSON.stringify(report, null, 2));

  if (!status.v35Applied) throw new Error("Le registre Neon ne confirme pas V35.");
  if (!status.coreReady) {
    console.error("\nV35 est traitée, mais le schéma métier Discover est incomplet. V35 ne crée pas Posts/Réactions/Commentaires/Abonnements : il faut restaurer les migrations de base correspondantes sans fabriquer de tables vides.");
    process.exitCode = 2;
  } else if (status.authMissing.length) {
    console.error("\nLes tables de session sont incomplètes. Consulte authenticationMissing avant de relancer le déploiement.");
    process.exitCode = 3;
  } else {
    console.log("\nSUCCÈS : V35 est enregistrée, les quatre tables métier Discover et le schéma central de session ont été vérifiés.");
  }
} catch (error) {
  console.error(`\nÉCHEC : ${error?.message || String(error)}`);
  process.exitCode ||= 1;
} finally {
  if (connected && client) await client.end().catch(() => {});
}
