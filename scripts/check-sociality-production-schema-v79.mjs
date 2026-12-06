import pg from "pg";

const connectionString = [
  process.env.DATABASE_URL,
  process.env.NEON_DATABASE_URL,
  process.env.POSTGRES_URL,
].find((value) => typeof value === "string" && value.trim());

if (!connectionString) {
  console.error("V79_SCHEMA_CHECK: DATABASE_URL, NEON_DATABASE_URL ou POSTGRES_URL est requis.");
  process.exit(2);
}

const required = {
  sociality_users: [
    "id", "email", "username", "display_name", "avatar_url", "bio", "role", "status",
    "created_at", "updated_at", "is_private", "suspended_until", "onboarding_completed_at",
    "account_type", "subscription_tier", "verification_status", "profile_banner_media_id",
    "profile_links", "profile_sections", "profile_customization",
  ],
  sociality_sessions: ["id", "user_id", "token_hash", "expires_at"],
  sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
  sociality_follows: ["follower_id", "following_id"],
  sociality_follow_requests: ["id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
  sociality_user_blocks: ["user_id", "blocked_user_id"],
  sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
  sociality_user_messaging_preferences: ["user_id", "allow_from"],
  sociality_message_requests: ["id", "conversation_id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
  sociality_conversations: ["id", "conversation_type", "created_at", "name", "description", "visibility", "created_by"],
  sociality_conversation_members: ["conversation_id", "user_id"],
  sociality_messages: ["id", "conversation_id", "sender_id", "content", "media_id", "created_at"],
  sociality_posts: ["id", "author_id", "content", "post_type", "visibility", "created_at", "category", "hashtags", "mentions", "location", "status", "deleted_at"],
  sociality_post_media: ["id", "post_id", "media_type", "mime_type", "file_name", "size_bytes", "position", "created_at"],
  sociality_reactions: ["post_id", "user_id", "reaction", "created_at"],
  sociality_comments: ["post_id"],
  sociality_close_friends: ["owner_id", "friend_id"],
};

const pool = new pg.Pool({
  connectionString: connectionString.trim(),
  max: 1,
  connectionTimeoutMillis: 8000,
  idleTimeoutMillis: 5000,
  query_timeout: 12000,
});

try {
  const ping = await pool.query("SELECT 1 AS ok");
  if (ping.rows[0]?.ok !== 1) throw new Error("Database ping returned an unexpected result.");

  const names = Object.keys(required);
  const result = await pool.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [names],
  );
  const found = new Map();
  for (const row of result.rows) {
    if (!found.has(row.table_name)) found.set(row.table_name, new Set());
    found.get(row.table_name).add(row.column_name);
  }

  const missing = [];
  for (const [table, columns] of Object.entries(required)) {
    if (!found.has(table)) {
      missing.push(`TABLE public.${table}`);
      continue;
    }
    for (const column of columns) {
      if (!found.get(table).has(column)) missing.push(`COLUMN public.${table}.${column}`);
    }
  }

  if (missing.length) {
    console.error(`V79_SCHEMA_CHECK: ${missing.length} élément(s) manquant(s).`);
    for (const item of missing) console.error(` - ${item}`);
    console.error("Action: exécuter migrations/20261206_sociality_production_repair_v79.sql dans Neon, puis relancer ce contrôle.");
    process.exitCode = 1;
  } else {
    console.log(`V79_SCHEMA_CHECK: OK — ${names.length} tables et toutes les colonnes requises sont présentes.`);
    console.log("Ce contrôle vérifie la structure, pas les parcours fonctionnels ni la capacité de charge.");
  }
} catch (error) {
  console.error("V79_SCHEMA_CHECK: connexion ou requête impossible.");
  console.error(`Code: ${typeof error?.code === "string" ? error.code : "UNKNOWN"}`);
  console.error(`Message: ${String(error?.message || error).slice(0, 300)}`);
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
