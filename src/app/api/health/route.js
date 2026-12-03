import { db, json } from "../../../lib/server/sociality.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    return await db(async (client) => {
      const result = await client.query(`
        SELECT current_database() AS database,
               to_regclass('public.sociality_users') AS users_table,
               to_regclass('public.sociality_posts') AS posts_table,
               to_regclass('public.sociality_stories') AS stories_table,
               to_regclass('public.sociality_media_assets') AS media_table
      `);
      const row = result.rows[0];
      return json({
        ok: true,
        database: "connected",
        databaseName: row.database,
        tables: {
          users: Boolean(row.users_table),
          posts: Boolean(row.posts_table),
          stories: Boolean(row.stories_table),
          media: Boolean(row.media_table),
        },
      });
    });
  } catch (error) {
    console.error("SOCIALITY_HEALTH_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 250),
    });
    return json({ ok: false, database: "unavailable" }, 503);
  }
}
