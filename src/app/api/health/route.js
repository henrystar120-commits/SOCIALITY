import { Client } from "pg";
import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";

export async function GET() {
  let client;

  try {
    if (!env.HYPERDRIVE?.connectionString) {
      throw new Error("Database binding unavailable");
    }

    client = new Client({
      connectionString: env.HYPERDRIVE.connectionString,
    });

    await client.connect();

    const result = await client.query(`
      SELECT
        current_database() AS database,
        to_regclass('public.sociality_users') AS users_table,
        to_regclass('public.sociality_posts') AS posts_table
    `);

    return Response.json({
      ok: true,
      database: "connected",
      tables: {
        users: !!result.rows[0].users_table,
        posts: !!result.rows[0].posts_table
      }
    });
  } catch {
    return Response.json({
      ok: false,
      database: "unavailable"
    }, { status: 503 });
  } finally {
    if (client) await client.end().catch(() => {});
  }
}