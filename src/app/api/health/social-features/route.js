import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUIRED_TABLES = [
  "sociality_users", "sociality_user_media", "sociality_stories", "sociality_profile_media", "sociality_story_media",
  "sociality_story_views", "sociality_close_friends", "sociality_story_responses",
  "sociality_story_highlights", "sociality_story_audio", "sociality_discover_hidden_posts",
];
const REQUIRED_COLUMNS = [
  ["sociality_users", "appearance_preferences"],
  ["sociality_users", "appearance_revision"],
  ["sociality_users", "appearance_updated_at"],
  ["sociality_users", "profile_customization"],
  ["sociality_users", "profile_banner_media_id"],
  ["sociality_users", "profile_links"],
  ["sociality_users", "profile_sections"],
  ["sociality_stories", "media_id"],
  ["sociality_stories", "media_type"],
  ["sociality_stories", "audience"],
  ["sociality_stories", "appearance"],
  ["sociality_stories", "interactive"],
  ["sociality_stories", "audio_id"],
  ["sociality_stories", "expires_at"],
];

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise pour vérifier les modules de ton compte." }, 401);
      const tableResult = await client.query(
        `SELECT table_name FROM information_schema.tables
          WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`, [REQUIRED_TABLES],
      );
      const columnResult = await client.query(
        `SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema = current_schema() AND (table_name, column_name) IN (
            SELECT x.table_name, x.column_name
              FROM unnest($1::text[], $2::text[]) AS x(table_name, column_name)
          )`, [REQUIRED_COLUMNS.map((x) => x[0]), REQUIRED_COLUMNS.map((x) => x[1])],
      );
      const tables = new Set(tableResult.rows.map((row) => row.table_name));
      const columns = new Set(columnResult.rows.map((row) => `${row.table_name}.${row.column_name}`));
      const missingTables = REQUIRED_TABLES.filter((name) => !tables.has(name));
      const missingColumns = REQUIRED_COLUMNS.map(([table, column]) => `${table}.${column}`).filter((name) => !columns.has(name));
      const profileReady = tables.has("sociality_profile_media") &&
        columns.has("sociality_users.profile_banner_media_id") &&
        columns.has("sociality_users.profile_customization");
      const storiesReady = ["sociality_story_media", "sociality_story_views", "sociality_close_friends", "sociality_story_responses", "sociality_story_highlights", "sociality_story_audio"].every((name) => tables.has(name)) &&
        ["media_id", "media_type", "audience", "appearance", "interactive", "audio_id", "expires_at"].every((name) => columns.has(`sociality_stories.${name}`));
      return json({
        ok: true,
        authenticated: true,
        profileMedia: { ready: profileReady },
        stories: { ready: storiesReady },
        deepPersonalizationMedia: { ready: tables.has("sociality_user_media") },
        migrationV34Ready: missingTables.length === 0 && missingColumns.length === 0,
        missingTables,
        missingColumns,
        nextStep: missingTables.length || missingColumns.length ? "Exécute migrations/20261129_sociality_phase4_media_repair_v34.sql dans Neon puis relance ce diagnostic." : "Les tables et colonnes de profil et de stories attendues sont présentes.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_FEATURE_HEALTH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Diagnostic indisponible. Vérifie la connexion PostgreSQL/Hyperdrive." }, 503);
  }
}
