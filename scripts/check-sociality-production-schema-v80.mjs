import pg from "pg";

const connectionString = [
  process.env.DATABASE_URL,
  process.env.NEON_DATABASE_URL,
  process.env.POSTGRES_URL,
].find((value) => typeof value === "string" && value.trim());

if (!connectionString) {
  console.error("V80_SCHEMA_CHECK: DATABASE_URL, NEON_DATABASE_URL ou POSTGRES_URL est requis.");
  process.exit(2);
}

const required = {
  sociality_users: ["id", "username", "display_name", "avatar_url", "status"],
  sociality_sessions: ["user_id", "token_hash", "expires_at"],
  sociality_follows: ["follower_id", "following_id"],
  sociality_follow_requests: ["id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
  sociality_conversations: ["id", "conversation_type", "created_at", "name", "description", "visibility", "created_by"],
  sociality_conversation_members: ["conversation_id", "user_id"],
  sociality_messages: ["id", "conversation_id", "sender_id", "content", "media_id", "created_at"],
  sociality_user_blocks: ["user_id", "blocked_user_id"],
  sociality_message_requests: ["id", "conversation_id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
  sociality_user_messaging_preferences: ["user_id", "allow_from"],
  sociality_message_request_reports: ["id", "request_id", "reporter_id", "reason", "created_at"],
};
const optional = {
  sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
  sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
};

const pool = new pg.Pool({
  connectionString: connectionString.trim(),
  max: 1,
  connectionTimeoutMillis: 8000,
  idleTimeoutMillis: 5000,
  query_timeout: 12000,
});

try {
  await pool.query("SELECT 1 AS ok");
  const allNames = [...Object.keys(required), ...Object.keys(optional)];
  const result = await pool.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema='public' AND table_name = ANY($1::text[])`,
    [allNames],
  );
  const found = new Map();
  for (const row of result.rows) {
    if (!found.has(row.table_name)) found.set(row.table_name, new Set());
    found.get(row.table_name).add(row.column_name);
  }
  const inspect = (requirements) => Object.entries(requirements).flatMap(([table, columns]) => {
    if (!found.has(table)) return [`TABLE public.${table}`];
    return columns.filter((column) => !found.get(table).has(column)).map((column) => `COLUMN public.${table}.${column}`);
  });
  const missing = inspect(required);
  const optionalMissing = inspect(optional);
  if (missing.length) {
    console.error(`V80_SCHEMA_CHECK: ${missing.length} core item(s) missing.`);
    for (const item of missing) console.error(` - ${item}`);
    console.error("Action: execute migrations/20261206_sociality_repair_v80.sql in the production Neon branch, then rerun this check.");
    process.exitCode = 1;
  } else {
    console.log("V80_SCHEMA_CHECK: PASS — database connected; authentication, messaging and follow schema present.");
    if (optionalMissing.length) {
      console.warn("Optional presentation metadata is incomplete; it does not block authentication, messaging or follows:");
      for (const item of optionalMissing) console.warn(` - ${item}`);
    } else {
      console.log("Optional profile-privacy and identity-badge metadata is also present.");
    }
  }
} catch (error) {
  console.error("V80_SCHEMA_CHECK: database connection/query failed.");
  console.error(`Code: ${typeof error?.code === "string" ? error.code : "UNKNOWN"}`);
  console.error(`Message: ${String(error?.message || error).slice(0, 300)}`);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
