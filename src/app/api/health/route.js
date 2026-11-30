import { db, json } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(`
        SELECT
          current_database() AS database,
          current_schema() AS schema,
          to_regclass('public.sociality_users') AS users_table,
          to_regclass('public.sociality_posts') AS posts_table
      `);
      const row = result.rows[0] || {};
      const tables = {
        users: Boolean(row.users_table),
        posts: Boolean(row.posts_table),
      };
      const ok = tables.users && tables.posts;
      return json({
        ok,
        database: "connected",
        schema: row.schema || null,
        tables,
        ...(ok ? {} : { error: "Tables principales SOCIALITY manquantes dans le schéma public." }),
      }, ok ? 200 : 503);
    });
  } catch (error) {
    const code = error?.code || "DATABASE_UNAVAILABLE";
    console.error("SOCIALITY_HEALTH_FAILED", { code });
    return json({
      ok: false,
      database: "unavailable",
      code,
      error: code === "DATABASE_URL_NOT_CONFIGURED"
        ? "DATABASE_URL manquante dans les variables Vercel."
        : "Connexion PostgreSQL Neon indisponible.",
    }, 503);
  }
}
