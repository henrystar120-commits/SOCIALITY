import pg from "pg";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const connectionString = [process.env.DATABASE_URL, process.env.NEON_DATABASE_URL, process.env.POSTGRES_URL]
  .find((value) => typeof value === "string" && value.trim());
if (!connectionString) {
  console.error("DATABASE_URL, NEON_DATABASE_URL ou POSTGRES_URL manque dans l'environnement.");
  process.exit(1);
}

const sql = await readFile(new URL("../migrations/20261203_sociality_identity_system_v41.sql", import.meta.url), "utf8");
const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000, query_timeout: 30000, statement_timeout: 30000 });
const rl = createInterface({ input, output });
try {
  await client.connect();
  const target = await client.query("SELECT current_database() AS database, current_schema() AS schema");
  console.log("=== CIBLE DE LA MIGRATION SOCIALITY V41 ===");
  console.log(`Base : ${target.rows[0]?.database || "inconnue"}`);
  console.log(`Schéma : ${target.rows[0]?.schema || "inconnu"}`);
  console.log("Migration additive : elle ajoute des colonnes et tables d'identité sans supprimer les comptes ni les publications.");
  const confirmation = await rl.question("Pour appliquer, tape exactement APPLY-SOCIALITY-IDENTITY-V41 : ");
  if (confirmation.trim() !== "APPLY-SOCIALITY-IDENTITY-V41") {
    console.log("Arrêt : confirmation non reçue. Aucune migration exécutée.");
    process.exitCode = 2;
  } else {
    await client.query(sql);
    const verify = await client.query(`
      SELECT
        to_regclass('public.sociality_user_identity_badges') IS NOT NULL AS badges_table,
        to_regclass('public.sociality_identity_audit') IS NOT NULL AS audit_table,
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_users' AND column_name='account_type') AS account_type_column,
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='sociality_users' AND column_name='subscription_tier') AS subscription_column
    `);
    const row = verify.rows[0];
    if (!row.badges_table || !row.audit_table || !row.account_type_column || !row.subscription_column) {
      throw new Error("Vérification post-migration incomplète.");
    }
    console.log("SUCCÈS : SOCIALITY Identity System V41 est installé dans Neon.");
    console.log("Aucun rôle administrateur n'a été modifié. Aucun badge n'a été attribué automatiquement.");
  }
} catch (error) {
  console.error("ÉCHEC V41 :", error?.code || error?.message || "erreur inconnue");
  process.exitCode = 1;
} finally {
  rl.close();
  await client.end().catch(() => {});
}
