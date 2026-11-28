import { db, json } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "database-check";
      const result = await client.query(`
        SELECT
          current_database() IS NOT NULL AS database_connected,
          to_regclass('public.sociality_users') IS NOT NULL AS users_table,
          to_regclass('public.sociality_sessions') IS NOT NULL AS sessions_table,
          to_regclass('public.sociality_posts') IS NOT NULL AS posts_table,
          to_regclass('public.sociality_stories') IS NOT NULL AS stories_table,
          to_regclass('public.sociality_conversations') IS NOT NULL AS conversations_table,
          to_regclass('public.sociality_messages') IS NOT NULL AS messages_table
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
      const schemaReady = tables.users && tables.sessions;
      return json(
        {
          ok: Boolean(row.database_connected) && schemaReady,
          service: "SOCIALITY",
          runtime: "vercel-nodejs",
          database: "connected",
          schemaReady,
          tables,
        },
        schemaReady ? 200 : 503,
      );
    });
  } catch (error) {
    console.error("SOCIALITY_HEALTH_FAILED", {
      stage,
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      name: typeof error?.name === "string" ? error.name : "Error",
    });
    return json(
      {
        ok: false,
        service: "SOCIALITY",
        runtime: "vercel-nodejs",
        database: "unavailable",
        diagnostic: {
          stage,
          code: typeof error?.code === "string" ? error.code : "UNKNOWN",
        },
      },
      503,
    );
  }
}
