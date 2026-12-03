export const runtime = "nodejs";
import { db, json } from "../../../../lib/server/sociality.js";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(
        `SELECT table_name, column_name, is_nullable
           FROM information_schema.columns
          WHERE table_schema = ANY (current_schemas(false))
            AND table_name IN ('sociality_users', 'sociality_sessions')`,
      );
      const found = new Map(
        result.rows.map((row) => [
          `${row.table_name}.${row.column_name}`,
          row,
        ]),
      );

      const required = [
        "sociality_users.id",
        "sociality_users.email",
        "sociality_users.username",
        "sociality_users.display_name",
        "sociality_users.password_hash",
        "sociality_users.avatar_url",
        "sociality_users.bio",
        "sociality_users.role",
        "sociality_users.status",
        "sociality_users.created_at",
        "sociality_sessions.id",
        "sociality_sessions.user_id",
        "sociality_sessions.token_hash",
        "sociality_sessions.expires_at",
      ];
      const missing = required.filter((column) => !found.has(column));
      const emailColumn = found.get("sociality_users.email");
      const emailOptional = emailColumn?.is_nullable === "YES";
      const tablesReady = missing.length === 0;
      const ready = tablesReady && emailOptional;

      if (!ready) {
        console.error("SOCIALITY_AUTH_SCHEMA_CHECK", {
          missing,
          emailOptional,
        });
      }

      return json({
        ok: ready,
        ready,
        authTablesReady: tablesReady,
        emailOptional,
        emailRequiredByDatabase: Boolean(emailColumn) && !emailOptional,
        missing,
        message: ready
          ? "Authentification prête. L'adresse e-mail est facultative."
          : !tablesReady
            ? "Le schéma des tables d'authentification est incomplet."
            : "La colonne email est encore obligatoire dans la base. Applique la migration SQL fournie avec le correctif.",
        diagnostic: ready
          ? null
          : !tablesReady
            ? "AUTH_SCHEMA_INCOMPLETE"
            : "EMAIL_COLUMN_NOT_NULL",
      }, ready ? 200 : 503);
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    console.error("SOCIALITY_AUTH_STATUS_FAILED", {
      code,
      message: String(error?.message || error).slice(0, 300),
    });
    return json({
      ok: false,
      ready: false,
      error: "La base de données d'authentification est indisponible.",
      diagnostic: code,
    }, 503);
  }
}
