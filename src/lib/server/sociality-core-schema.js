import { findMissingPublicColumns, findMissingPublicRelations } from "./sociality-diagnostics.js";

// Keep each feature's preflight limited to the relations it actually needs.
// Profile decoration (badges, banners and field-privacy metadata) is optional;
// it must not disable session resolution, conversations or follows.
const AUTH_COLUMNS = {
  sociality_users: ["id", "username", "display_name", "avatar_url", "status"],
  sociality_sessions: ["user_id", "token_hash", "expires_at"],
};

export const SOCIALITY_AUTH_SCHEMA = {
  relations: ["sociality_users", "sociality_sessions"],
  columns: AUTH_COLUMNS,
};

export const SOCIALITY_FOLLOW_SCHEMA = {
  relations: [
    "sociality_users",
    "sociality_sessions",
    "sociality_follows",
    "sociality_user_blocks",
    "sociality_follow_requests",
  ],
  columns: {
    ...AUTH_COLUMNS,
    sociality_follows: ["follower_id", "following_id"],
    sociality_user_blocks: ["user_id", "blocked_user_id"],
    sociality_follow_requests: ["id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
  },
};

export const SOCIALITY_SEARCH_SCHEMA = {
  relations: ["sociality_users", "sociality_sessions", "sociality_follows"],
  columns: { ...AUTH_COLUMNS, sociality_follows: ["follower_id", "following_id"] },
};

export const SOCIALITY_MESSAGE_SCHEMA = {
  relations: [
    "sociality_users",
    "sociality_sessions",
    "sociality_conversations",
    "sociality_conversation_members",
    "sociality_messages",
    "sociality_user_blocks",
    "sociality_message_requests",
    "sociality_user_messaging_preferences",
    "sociality_follows",
  ],
  columns: {
    ...AUTH_COLUMNS,
    sociality_conversations: ["id", "conversation_type", "created_at", "name", "description", "visibility", "created_by"],
    sociality_conversation_members: ["conversation_id", "user_id"],
    sociality_messages: ["id", "conversation_id", "sender_id", "content", "media_id", "created_at"],
    sociality_user_blocks: ["user_id", "blocked_user_id"],
    sociality_message_requests: ["id", "conversation_id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
    sociality_user_messaging_preferences: ["user_id", "allow_from"],
    sociality_follows: ["follower_id", "following_id"],
  },
};

export const SOCIALITY_BASE_RELATIONS = [
  "sociality_users", "sociality_sessions", "sociality_posts", "sociality_post_media",
  "sociality_reactions", "sociality_comments", "sociality_follows", "sociality_stories",
  "sociality_conversations", "sociality_conversation_members", "sociality_messages",
];

export async function inspectSocialitySchema(client, schema = {}) {
  const [missingRelations, missingColumns] = await Promise.all([
    findMissingPublicRelations(client, schema.relations || []),
    findMissingPublicColumns(client, schema.columns || {}),
  ]);
  return {
    ready: missingRelations.length === 0 && missingColumns.length === 0,
    missingRelations,
    missingColumns,
  };
}

export function schemaUnavailable(json, details, feature) {
  return json({
    ok: false,
    error: `Le schéma Neon nécessaire à ${feature} est incomplet. Applique V80 (inclut V51 confidentialité/messagerie et V70 compatibilité média de messagerie), puis consulte /api/health/sociality-diagnostics.`,
    code: "SOCIALITY_CORE_SCHEMA_INCOMPLETE",
    feature,
    missingRelations: details.missingRelations,
    missingColumns: details.missingColumns,
    migration: "migrations/20261206_sociality_repair_v80.sql",
  }, 503);
}
