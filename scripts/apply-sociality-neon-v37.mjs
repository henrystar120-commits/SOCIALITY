import { readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const migrationPath = resolve(here, "../database/migrations/20261201_sociality_neon_media_compat_v37.sql");
const branch = String(process.env.NEON_BRANCH || "").trim();
const branchId = String(process.env.NEON_BRANCH_ID || "").trim();
const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

if (branch !== "production") {
  throw new Error(`NEON_BRANCH doit être exactement production (valeur actuelle : ${branch || "absente"}). Aucune migration lancée.`);
}
if (!branchId) {
  throw new Error("NEON_BRANCH_ID est absent de .env.local. Aucune migration lancée.");
}
if (!connectionString) {
  throw new Error("DATABASE_URL_UNPOOLED et DATABASE_URL sont absentes de .env.local.");
}

const sql = await readFile(migrationPath, "utf8");
const client = new pg.Client({
  connectionString,
  ssl: true,
  connectionTimeoutMillis: 15000,
  application_name: "sociality-neon-v37-migration",
});

const rl = createInterface({ input, output });
try {
  await client.connect();
  const identity = await client.query(`
    SELECT current_database() AS database,
           current_schema() AS schema,
           current_setting('transaction_read_only') AS read_only
  `);
  const db = identity.rows[0];

  console.log("\nSOCIALITY V37 — cible Neon vérifiée");
  console.log(`Branche déclarée : ${branch}`);
  console.log(`Branch ID        : ${branchId}`);
  console.log(`Base             : ${db.database}`);
  console.log(`Schéma           : ${db.schema}`);
  console.log(`Read-only        : ${db.read_only}`);

  if (db.database !== "neondb" || db.schema !== "public" || db.read_only !== "off") {
    throw new Error("La cible SQL ne correspond pas à la base attendue ou n'est pas accessible en écriture. Migration annulée.");
  }

  const answer = await rl.question("Pour appliquer uniquement la migration additive V37 à Neon production, tape exactement MIGRER-V37 : ");
  if (answer !== "MIGRER-V37") {
    console.log("Annulé. Aucune modification SQL appliquée.");
    process.exitCode = 0;
  } else {
    await client.query(sql);
    console.log("\nV37 APPLIQUÉE AVEC SUCCÈS.");
    const verification = await client.query(`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema='public'
        AND (
          (table_name='sociality_media_assets' AND column_name IN ('id','provider','media_type','object_key','original_name','content_type','byte_size','kind','status','uploaded_at'))
          OR (table_name='sociality_stories' AND column_name IN ('media_id','media_type','audience','appearance'))
          OR (table_name='sociality_messages' AND column_name='media_id')
          OR (table_name='sociality_posts' AND column_name IN ('category','media_ids','metadata'))
          OR (table_name='sociality_users' AND column_name='profile_banner_url')
        )
      ORDER BY table_name, ordinal_position
    `);
    for (const row of verification.rows) {
      console.log(`${row.table_name}.${row.column_name} (${row.data_type})`);
    }
  }
} catch (error) {
  try { await client.query("ROLLBACK"); } catch {}
  console.error("\nÉCHEC V37 :", error?.message || error);
  process.exitCode = 1;
} finally {
  rl.close();
  await client.end().catch(() => {});
}
