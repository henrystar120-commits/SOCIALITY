import { Client } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getDatabaseConnectionString() {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.NEON_DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.HYPERDRIVE_CONNECTION_STRING,
  ];

  const connectionString = candidates.find(
    (value) => typeof value === "string" && value.trim().length > 0,
  );

  if (!connectionString) {
    const error = new Error("Database connection is not configured.");
    error.code = "DATABASE_URL_NOT_CONFIGURED";
    throw error;
  }

  return connectionString.trim();
}

export async function GET() {
  let client;

  try {
    client = new Client({
      connectionString: getDatabaseConnectionString(),
      connectionTimeoutMillis: 10_000,
      query_timeout: 10_000,
      keepAlive: true,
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
        users: Boolean(result.rows[0]?.users_table),
        posts: Boolean(result.rows[0]?.posts_table),
      },
    });
  } catch (error) {
    console.error("SOCIALITY_HEALTH_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      name: typeof error?.name === "string" ? error.name : "Error",
    });

    return Response.json(
      { ok: false, database: "unavailable" },
      { status: 503 },
    );
  } finally {
    if (client) {
      await client.end().catch(() => {});
    }
  }
}
