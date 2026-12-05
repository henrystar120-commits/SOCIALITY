import { db, json } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUIRED_COLUMNS = [
  ["sociality_users", "id"],
  ["sociality_users", "username"],
  ["sociality_users", "password_hash"],
  ["sociality_users", "role"],
  ["sociality_users", "status"],
  ["sociality_sessions", "id"],
  ["sociality_sessions", "user_id"],
  ["sociality_sessions", "token_hash"],
  ["sociality_sessions", "expires_at"],
];

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(
        `SELECT table_name, column_name, is_nullable
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name IN ('sociality_users', 'sociality_sessions', 'sociality_user_identity_badges')`,
      );
      const found = new Map(result.rows.map((row) => [`${row.table_name}.${row.column_name}`, row]));
      const missing = REQUIRED_COLUMNS
        .map(([table, column]) => `${table}.${column}`)
        .filter((key) => !found.has(key));
      const emailColumn = found.get("sociality_users.email");
      const emailOptional = emailColumn?.is_nullable === "YES";
      const badgeTableReady = found.has("sociality_user_identity_badges.user_id")
        && found.has("sociality_user_identity_badges.badge_key")
        && found.has("sociality_user_identity_badges.granted_at")
        && found.has("sociality_user_identity_badges.expires_at");
      const ready = missing.length === 0;

      if (!ready) console.error("SOCIALITY_AUTH_SCHEMA_CHECK", { missing });
      return json({
        ok: ready,
        ready,
        authTablesReady: ready,
        identityBadgesReady: badgeTableReady,
        emailColumnPresent: Boolean(emailColumn),
        emailOptional,
        missing,
        message: ready
          ? "Le schéma de session est disponible."
          : "Le schéma d'authentification est incomplet. Consulte /api/health/schema pour identifier les éléments manquants.",
        diagnostic: ready ? null : "AUTH_SCHEMA_INCOMPLETE",
      }, ready ? 200 : 503);
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    console.error("SOCIALITY_AUTH_STATUS_FAILED", { code });
    return json({
      ok: false,
      ready: false,
      error: error?.code === "DATABASE_URL_NOT_CONFIGURED"
        ? "DATABASE_URL est absente des variables serveur."
        : "La base Neon ne répond pas à la vérification d'authentification.",
      diagnostic: code,
    }, 503);
  }
}
