import { db, json } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(`
        SELECT
          current_database() AS database_name,
          to_regclass('public.sociality_users') AS users_table,
          to_regclass('public.sociality_sessions') AS sessions_table,
          to_regclass('public.sociality_posts') AS posts_table,
          to_regclass('public.sociality_stories') AS stories_table,
          to_regclass('public.sociality_conversations') AS conversations_table,
          to_regclass('public.sociality_messages') AS messages_table
      `);
      const row = result.rows[0] || {};
      const tables = {
        users: Boolean(row.users_table),
        sessions: Boolean(row.sessions_table),
        posts: Boolean(row.posts_table),
        stories: Boolean(row.stories_table),
        conversations: Boolean(row.conversations_table),
        messages: Boolean(row.messages_table),
      };
      const coreReady = tables.users && tables.sessions;
      return json({
        ok: coreReady,
        database: "connected",
        tables,
      }, coreReady ? 200 : 503);
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    const notConfigured = code === "DATABASE_URL_NOT_CONFIGURED";
    console.error("SOCIALITY_HEALTH_FAILED", {
      code,
      name: typeof error?.name === "string" ? error.name : "Error",
    });
    return json({
      ok: false,
      database: notConfigured ? "not-configured" : "unavailable",
      diagnostic: notConfigured ? "DATABASE_URL_NOT_CONFIGURED" : "DATABASE_UNAVAILABLE",
    }, 503);
  }
}
