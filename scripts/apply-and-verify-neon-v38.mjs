import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { probeMediaBucket } from "../src/lib/server/sociality-media.js";

const EXPECTED_BRANCH = "production";
const EXPECTED_BRANCH_ID = "br-small-shadow-bdp88fk8";
const EXPECTED_DATABASE = "neondb";
const CONFIRMATION = "MIGRER-V38-PRODUCTION";
const MIGRATION_KEY = "V38_NEON_OBJECT_STORAGE";
const MIGRATION_LEDGER = "sociality_neon_migration_ledger";

function fail(message) {
  console.error(`\nARRÊT : ${message}`);
  process.exitCode = 1;
}

function required(name) {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error(`Variable ${name} absente de .env.local.`);
  return value;
}

async function askConfirmation() {
  const readline = await import("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`\nCette opération modifie le schéma Neon PRODUCTION. Pour confirmer, tape exactement ${CONFIRMATION} : `)).trim();
    return answer === CONFIRMATION;
  } finally {
    rl.close();
  }
}

const connectionString = required("DATABASE_URL");
const branch = required("NEON_BRANCH");
const branchId = required("NEON_BRANCH_ID");
required("AWS_ACCESS_KEY_ID");
required("AWS_SECRET_ACCESS_KEY");
required("AWS_ENDPOINT_URL_S3");

if (branch !== EXPECTED_BRANCH) throw new Error(`Branche déclarée inattendue : ${branch}. Attendu : ${EXPECTED_BRANCH}.`);
if (branchId !== EXPECTED_BRANCH_ID) throw new Error(`Branch ID inattendu : ${branchId}. Attendu : ${EXPECTED_BRANCH_ID}.`);

const client = new pg.Client({
  connectionString,
  ssl: true,
  connectionTimeoutMillis: 15000,
  statement_timeout: 120000,
});

let connected = false;
try {
  await client.connect();
  connected = true;

  const identity = await client.query(`
    SELECT current_database() AS database,
           current_schema() AS schema,
           current_setting('transaction_read_only') AS read_only
  `);
  const target = identity.rows[0];

  console.log("\n=== CIBLE NEON ===");
  console.log(`Branche : ${branch}`);
  console.log(`Branch ID : ${branchId}`);
  console.log(`Base : ${target.database}`);
  console.log(`Schéma : ${target.schema}`);
  console.log(`Read-only : ${target.read_only}`);

  if (target.database !== EXPECTED_DATABASE || target.schema !== "public" || target.read_only !== "off") {
    throw new Error("La base, le schéma ou le mode de connexion ne correspond pas à la cible attendue.");
  }

  const prereq = await client.query(`
    SELECT
      to_regclass('public.sociality_users') IS NOT NULL AS users,
      to_regclass('public.sociality_posts') IS NOT NULL AS posts,
      to_regclass('public.sociality_stories') IS NOT NULL AS stories,
      to_regclass('public.sociality_media_assets') IS NOT NULL AS media_assets,
      to_regclass('public.sociality_post_media') IS NOT NULL AS post_media
  `);
  const p = prereq.rows[0];
  if (!p.users || !p.posts || !p.stories || !p.media_assets || !p.post_media) {
    throw new Error("Les tables de base attendues sont incomplètes. Migration annulée.");
  }

  const countsBefore = await client.query(`
    SELECT
      (SELECT COUNT(*)::bigint FROM public.sociality_users) AS users,
      (SELECT COUNT(*)::bigint FROM public.sociality_posts) AS posts,
      (SELECT COUNT(*)::bigint FROM public.sociality_stories) AS stories,
      (SELECT COUNT(*)::bigint FROM public.sociality_messages) AS messages,
      (SELECT COUNT(*)::bigint FROM public.sociality_post_media) AS post_media
  `);
  console.log("\nComptages avant migration :", JSON.stringify(countsBefore.rows[0]));

  // Use a dedicated TEXT-keyed ledger. Some existing SOCIALITY databases
  // already have public.sociality_schema_migrations.version as INTEGER;
  // querying that legacy table with a text migration name causes PostgreSQL
  // to raise "invalid input syntax for type integer" before the migration.
  const migrationTable = await client.query(
    `SELECT to_regclass('public.${MIGRATION_LEDGER}') AS name`,
  );
  let alreadyApplied = false;
  if (migrationTable.rows[0]?.name) {
    const applied = await client.query(
      `SELECT 1 FROM public.${MIGRATION_LEDGER} WHERE migration_key=$1 LIMIT 1`,
      [MIGRATION_KEY],
    );
    alreadyApplied = applied.rowCount > 0;
  }

  if (!alreadyApplied) {
    if (!(await askConfirmation())) throw new Error("Confirmation non reçue. Aucune migration exécutée.");
    const here = path.dirname(fileURLToPath(import.meta.url));
    const migrationPath = path.resolve(here, "../migrations/20261202_sociality_neon_object_storage_v38.sql");
    const sql = await fs.readFile(migrationPath, "utf8");
    console.log("\nApplication de la migration V38…");
    await client.query(sql);
    console.log("Migration SQL exécutée.");
  } else {
    console.log("\nV38 est déjà enregistrée. Aucune migration rejouée.");
  }

  const requiredTables = [
    "sociality_user_media", "sociality_profile_media", "sociality_post_media",
    "sociality_stories", "sociality_story_media", "sociality_story_audio",
    "sociality_story_views", "sociality_close_friends", "sociality_story_responses",
    "sociality_story_highlights", "sociality_discover_hidden_posts", MIGRATION_LEDGER,
  ];
  const result = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name=ANY($1::text[])`,
    [requiredTables],
  );
  const present = new Set(result.rows.map((row) => row.table_name));
  const missing = requiredTables.filter((table) => !present.has(table));
  const migrationCheck = await client.query(
    `SELECT migration_key, applied_at FROM public.${MIGRATION_LEDGER} WHERE migration_key=$1 LIMIT 1`,
    [MIGRATION_KEY],
  );
  if (missing.length || migrationCheck.rowCount !== 1) {
    throw new Error(`V38 incomplète. Tables manquantes : ${missing.join(", ") || "aucune"}.`);
  }

  const countsAfter = await client.query(`
    SELECT
      (SELECT COUNT(*)::bigint FROM public.sociality_users) AS users,
      (SELECT COUNT(*)::bigint FROM public.sociality_posts) AS posts,
      (SELECT COUNT(*)::bigint FROM public.sociality_stories) AS stories,
      (SELECT COUNT(*)::bigint FROM public.sociality_messages) AS messages,
      (SELECT COUNT(*)::bigint FROM public.sociality_post_media) AS post_media,
      CASE WHEN to_regclass('public.sociality_post_media_legacy_v37') IS NULL THEN NULL
           ELSE (SELECT COUNT(*)::bigint FROM public.sociality_post_media_legacy_v37) END AS legacy_post_media
  `);
  console.log("\nComptages après migration :", JSON.stringify(countsAfter.rows[0]));

  console.log("\nTest réel Neon Object Storage :");
  const storage = await probeMediaBucket();
  console.log(JSON.stringify({
    provider: "Neon Object Storage",
    bucket: process.env.NEON_STORAGE_BUCKET || "uploads",
    configured: storage.configured,
    writable: storage.writable,
    readable: storage.readable,
    deletable: storage.deletable,
    ready: storage.ready,
    reason: storage.reason || null,
    code: storage.code || null,
  }, null, 2));
  if (!storage.ready) throw new Error("Le schéma V38 est prêt, mais le test PUT/GET/DELETE du bucket a échoué.");

  console.log("\nSUCCÈS : migration V38 et Neon Object Storage vérifiés.");
  console.log("Le déploiement Vercel n'a pas été lancé par ce script.");
} catch (error) {
  fail(error?.message || String(error));
} finally {
  if (connected) await client.end().catch(() => {});
}

if (process.exitCode) process.exit(process.exitCode);
