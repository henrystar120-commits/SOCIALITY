import fs from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import pg from "pg";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = path.join(root, "migrations", "20261203_sociality_algo_core_v44.sql");
const connectionString = [process.env.DATABASE_URL, process.env.NEON_DATABASE_URL, process.env.POSTGRES_URL]
  .find((value) => typeof value === "string" && value.trim());

if (!connectionString) {
  console.error("ERREUR : DATABASE_URL, NEON_DATABASE_URL ou POSTGRES_URL est absent.");
  console.error("Lance ce script avec --env-file=.env.local et ne partage jamais ce fichier.");
  process.exit(1);
}

const sql = await fs.readFile(migrationPath, "utf8");
const client = new pg.Client({ connectionString, connectionTimeoutMillis: 12000, query_timeout: 30000 });
const rl = createInterface({ input, output });

try {
  await client.connect();
  const target = await client.query("SELECT current_database() AS database, current_schema() AS schema");
  const database = target.rows[0]?.database;
  const schema = target.rows[0]?.schema;
  console.log("=== SOCIALITY · ALGO CORE V44 ===");
  console.log(`Base : ${database}`);
  console.log(`Schéma courant : ${schema}`);
  console.log("Migration additive : conversations, préférences, connaissances et retours ALGO.");
  console.log("Aucun compte, publication, média ou rôle existant ne sera modifié.");

  if (database !== "neondb") {
    throw new Error(`Base inattendue (${database || "inconnue"}). La migration attend la base SOCIALITY neondb.`);
  }
  if (schema !== "public") {
    throw new Error(`Schéma inattendu (${schema || "inconnu"}). La migration cible public.`);
  }

  const already = await client.query(
    "SELECT version, applied_at FROM public.sociality_algo_migration_ledger WHERE version = $1",
    ["V44_ALGO_CORE"],
  ).catch((error) => {
    if (error?.code === "42P01") return { rows: [] };
    throw error;
  });

  if (already.rowCount) {
    const verify = await client.query(`
      SELECT
        to_regclass('public.sociality_algo_threads') IS NOT NULL AS threads,
        to_regclass('public.sociality_algo_messages') IS NOT NULL AS messages,
        to_regclass('public.sociality_algo_preferences') IS NOT NULL AS preferences,
        to_regclass('public.sociality_algo_knowledge') IS NOT NULL AS knowledge,
        to_regclass('public.sociality_algo_feedback') IS NOT NULL AS feedback
    `);
    const checks = verify.rows[0];
    if (Object.values(checks).some((value) => value !== true)) {
      throw new Error("Le registre V44 existe, mais au moins une table ALGO est absente. Vérifie le schéma avant toute réparation.");
    }
    console.log(`V44 est déjà appliquée (${already.rows[0].applied_at}). Tables vérifiées :`, checks);
    process.exitCode = 0;
  } else {
    const confirmation = await rl.question("Pour appliquer la migration, tape exactement APPLY-ALGO-CORE-V44 : ");
    if (confirmation.trim() !== "APPLY-ALGO-CORE-V44") {
      console.log("ANNULÉ : aucune migration exécutée.");
      process.exitCode = 0;
    } else {
      await client.query(sql);
      const verify = await client.query(`
        SELECT
          to_regclass('public.sociality_algo_threads') IS NOT NULL AS threads,
          to_regclass('public.sociality_algo_messages') IS NOT NULL AS messages,
          to_regclass('public.sociality_algo_preferences') IS NOT NULL AS preferences,
          to_regclass('public.sociality_algo_knowledge') IS NOT NULL AS knowledge,
          to_regclass('public.sociality_algo_feedback') IS NOT NULL AS feedback,
          to_regclass('public.sociality_algo_migration_ledger') IS NOT NULL AS ledger
      `);
      const checks = verify.rows[0];
      if (Object.values(checks).some((value) => value !== true)) {
        throw new Error("La migration s'est exécutée, mais une vérification de table a échoué.");
      }
      const counts = await client.query(`
        SELECT
          (SELECT COUNT(*)::int FROM public.sociality_algo_knowledge) AS knowledge_entries,
          (SELECT COUNT(*)::int FROM public.sociality_algo_threads) AS threads,
          (SELECT COUNT(*)::int FROM public.sociality_algo_messages) AS messages
      `);
      console.log("SUCCÈS : ALGO CORE V44 est installé dans Neon.");
      console.log("Tables vérifiées :", checks);
      console.log("Comptages initiaux :", counts.rows[0]);
      console.log("Aucun fournisseur IA externe n'est configuré ou appelé par ce moteur.");
    }
  }
} catch (error) {
  console.error("ÉCHEC DE LA MIGRATION ALGO V44 :", error?.message || error);
  if (error?.code) console.error("Code PostgreSQL :", error.code);
  process.exitCode = 1;
} finally {
  rl.close();
  await client.end().catch(() => {});
}
