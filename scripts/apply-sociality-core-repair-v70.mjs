import pg from "pg";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const raw = readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, source] = match;
    if (process.env[key] !== undefined) continue;
    let value = source.trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "").trim();
    process.env[key] = value.replace(/\\n/g, "\n");
  }
}

for (const file of [".env.local", ".env", ".env.production.local", ".env.development.local"]) {
  loadEnvFile(path.join(root, file));
}

const connectionString = [process.env.DATABASE_URL, process.env.NEON_DATABASE_URL, process.env.POSTGRES_URL]
  .find((value) => typeof value === "string" && value.trim());
if (!connectionString) {
  console.error("DATABASE_URL manquant. Ajoute la chaîne Neon de la branche Production dans .env.local (ne la colle jamais dans le chat). ");
  process.exit(1);
}

const baseRelations = [
  "sociality_users", "sociality_sessions", "sociality_posts", "sociality_reactions",
  "sociality_comments", "sociality_follows", "sociality_stories",
  "sociality_conversations", "sociality_conversation_members", "sociality_messages",
];
const baseColumns = {
  sociality_users: ["id", "email", "username", "display_name", "avatar_url", "bio", "role", "status", "created_at", "updated_at"],
  sociality_sessions: ["id", "user_id", "token_hash", "expires_at"],
  sociality_posts: ["id", "author_id", "content", "post_type", "status", "visibility", "created_at"],
  sociality_reactions: ["post_id", "user_id", "reaction", "created_at"],
  sociality_comments: ["id", "post_id", "author_id", "content", "created_at"],
  sociality_follows: ["follower_id", "following_id"],
  sociality_stories: ["id", "author_id"],
  sociality_conversations: ["id", "conversation_type", "created_at"],
  sociality_conversation_members: ["conversation_id", "user_id"],
  sociality_messages: ["id", "conversation_id", "sender_id", "content", "created_at"],
};

const migrations = [
  { label: "V35 Discover + stockage + médias de publications", file: "migrations/20261129_sociality_storage_integrity_v35.sql" },
  { label: "V30 groupes de messagerie", file: "migrations/20261129_sociality_messaging_groups.sql", wrap: true },
  { label: "V51 confidentialité + demandes de messages + préférences", file: "migrations/20261203_sociality_capabilities_v51.sql" },
  { label: "V62 synchronisation du fil + badges + médias", file: "migrations/20261204_sociality_feed_sync_v62.sql" },
  { label: "V69 comptes privés + demandes d'abonnement + modération", file: "migrations/20261205_sociality_account_privacy_moderation_v69.sql" },
  { label: "V70 compatibilité media_id de messagerie", file: "migrations/20261205_sociality_message_media_compat_v70.sql" },
];

const rl = createInterface({ input, output });
const client = new Client({ connectionString, connectionTimeoutMillis: 12000, query_timeout: 60000, ssl: { rejectUnauthorized: true } });
let connected = false;
try {
  await client.connect();
  connected = true;
  const info = await client.query(`SELECT current_database() AS database, current_user AS db_user, current_schema() AS schema, inet_server_addr()::text AS server_addr`);
  console.log("Connexion Neon établie.");
  console.log(`Base : ${info.rows[0]?.database || "inconnue"} | Schéma : ${info.rows[0]?.schema || "public"} | Utilisateur DB : ${info.rows[0]?.db_user || "inconnu"}`);
  console.log("Aucune URL, aucun mot de passe et aucune clé ne seront affichés.");

  const presentRelations = await client.query(
    `SELECT name FROM unnest($1::text[]) AS requested(name)
      WHERE to_regclass('public.' || requested.name) IS NOT NULL ORDER BY name`, [baseRelations]);
  const existing = new Set(presentRelations.rows.map((row) => row.name));
  const missingRelations = baseRelations.filter((name) => !existing.has(name));
  const entries = Object.entries(baseColumns).flatMap(([table, columns]) => columns.map((column) => [table, column]));
  const columnResult = await client.query(
    `SELECT requested.table_name, requested.column_name
       FROM unnest($1::text[], $2::text[]) AS requested(table_name, column_name)
       LEFT JOIN information_schema.columns actual
         ON actual.table_schema='public' AND actual.table_name=requested.table_name AND actual.column_name=requested.column_name
      WHERE actual.column_name IS NULL ORDER BY requested.table_name, requested.column_name`,
    [entries.map(([table]) => table), entries.map(([, column]) => column)]);
  const missingColumns = columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`);
  if (missingRelations.length || missingColumns.length) {
    console.error("Pré-requis des tables historiques non satisfaits. Aucune migration n'a été lancée.");
    if (missingRelations.length) console.error("Tables absentes :", missingRelations.join(", "));
    if (missingColumns.length) console.error("Colonnes absentes :", missingColumns.join(", "));
    console.error("Il manque une ou plusieurs migrations historiques de base. Ne crée pas de tables sociales vides : il faut restaurer/appliquer le socle correspondant.");
    process.exitCode = 2;
  } else {
    console.log(`Pré-requis historiques validés : ${baseRelations.length} tables et colonnes essentielles présentes. V35 créera/réparera les métadonnées de médias de publication avant V51/V62.`);
    console.log("Migrations prévues :");
    migrations.forEach((migration, index) => console.log(`  ${index + 1}. ${migration.label}`));
    console.log("Ces migrations sont additives/rejouables. V35 élargit certaines contraintes de taille des Stories, sans supprimer de lignes ni de publications.");
    const answer = await rl.question("Pour appliquer ces migrations sur CETTE base Neon, saisis APPLIQUER-SOCIALITY-CORE-V70 : ");
    if (answer.trim() !== "APPLIQUER-SOCIALITY-CORE-V70") {
      console.log("Annulé. Aucune migration n'a été exécutée.");
    } else {
      for (const migration of migrations) {
        const sql = await readFile(path.join(root, migration.file), "utf8");
        console.log(`Application : ${migration.label}…`);
        try {
          if (migration.wrap) {
            await client.query("BEGIN");
            try { await client.query(sql); await client.query("COMMIT"); }
            catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
          } else {
            await client.query(sql);
          }
          console.log("  OK");
          if (migration.file === "migrations/20261129_sociality_storage_integrity_v35.sql") {
            const mediaCheck = await client.query(
              `SELECT requested.column_name
                 FROM unnest($1::text[]) AS requested(column_name)
                 LEFT JOIN information_schema.columns actual
                   ON actual.table_schema='public' AND actual.table_name='sociality_post_media' AND actual.column_name=requested.column_name
                WHERE actual.column_name IS NULL ORDER BY requested.column_name`,
              [["id", "post_id", "owner_id", "media_type", "mime_type", "file_name", "storage_provider", "storage_key", "size_bytes", "position", "created_at"]],
            );
            if (mediaCheck.rows.length) {
              console.error("V35 n'a pas produit le schéma attendu pour sociality_post_media :", mediaCheck.rows.map((row) => row.column_name).join(", "));
              process.exitCode = 4;
              break;
            }
            console.log("  Vérification post-V35 : sociality_post_media est prêt pour V51/V62.");
          }
        } catch (error) {
          console.error(`  ÉCHEC sur ${migration.file}: code=${error?.code || "UNKNOWN"}; ${String(error?.message || error).slice(0, 260)}`);
          console.error("Arrêt immédiat. Les migrations précédentes restent appliquées; elles sont conçues pour être rejouées après correction.");
          process.exitCode = 3;
          break;
        }
      }

      if (!process.exitCode) {
        const required = {
          sociality_users: ["id", "email", "username", "display_name", "avatar_url", "bio", "role", "status", "created_at", "updated_at", "is_private", "suspended_until", "onboarding_completed_at", "account_type", "subscription_tier", "verification_status", "profile_banner_media_id", "profile_links", "profile_sections", "profile_customization"],
          sociality_sessions: ["id", "user_id", "token_hash", "expires_at"],
          sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
          sociality_posts: ["id", "author_id", "status", "visibility", "created_at", "deleted_at"],
          sociality_post_media: ["id", "post_id", "owner_id", "media_type", "mime_type", "storage_provider", "storage_key", "size_bytes", "position", "created_at"],
          sociality_reactions: ["post_id", "user_id", "reaction", "created_at"],
          sociality_comments: ["id", "post_id", "author_id", "content", "created_at"],
          sociality_follows: ["follower_id", "following_id"],
          sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
          sociality_user_blocks: ["user_id", "blocked_user_id"],
          sociality_follow_requests: ["id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
          sociality_conversations: ["id", "conversation_type", "created_at", "name", "description", "visibility", "created_by"],
          sociality_conversation_members: ["conversation_id", "user_id"],
          sociality_messages: ["id", "conversation_id", "sender_id", "content", "media_id", "created_at"],
          sociality_message_requests: ["id", "conversation_id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
          sociality_user_messaging_preferences: ["user_id", "allow_from", "updated_at"],
          sociality_discover_hidden_posts: ["user_id", "post_id", "created_at"],
          sociality_story_highlights: ["id", "owner_id", "story_id", "title", "created_at"],
        };
        const verifyEntries = Object.entries(required).flatMap(([table, columns]) => columns.map((column) => [table, column]));
        const verify = await client.query(
          `SELECT requested.table_name, requested.column_name
             FROM unnest($1::text[], $2::text[]) AS requested(table_name, column_name)
             LEFT JOIN information_schema.columns actual
               ON actual.table_schema='public' AND actual.table_name=requested.table_name AND actual.column_name=requested.column_name
            WHERE actual.column_name IS NULL ORDER BY requested.table_name, requested.column_name`,
          [verifyEntries.map(([table]) => table), verifyEntries.map(([, column]) => column)]);
        if (verify.rows.length) {
          console.error("Migrations exécutées, mais vérification finale incomplète :");
          verify.rows.forEach((row) => console.error(`  - ${row.table_name}.${row.column_name}`));
          process.exitCode = 4;
        } else {
          console.log("\nVÉRIFICATION FINALE RÉUSSIE : auth, publications, abonnements, demandes privées, Discover et messagerie disposent de leur schéma requis.");
          console.log("Les envois de texte sont disponibles. Les pièces jointes de messagerie nécessitent toujours un module media-assets dédié si celui-ci n'est pas déjà présent.");
        }
      }
    }
  }
} catch (error) {
  console.error(`Connexion ou pré-vérification impossible : code=${error?.code || "UNKNOWN"}; ${String(error?.message || error).slice(0, 260)}`);
  process.exitCode = process.exitCode || 1;
} finally {
  rl.close();
  if (connected) await client.end().catch(() => {});
}
