import { findMissingPublicColumns, findMissingPublicRelations } from "./sociality-diagnostics.js";

const AUTH_COLUMNS = {
  sociality_users: ["id", "email", "username", "display_name", "avatar_url", "bio", "role", "status", "created_at", "updated_at", "is_private", "suspended_until", "onboarding_completed_at", "account_type", "subscription_tier", "verification_status", "profile_banner_media_id", "profile_links", "profile_sections", "profile_customization"],
  sociality_sessions: ["id", "user_id", "token_hash", "expires_at"],
  sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
};

export const SOCIALITY_AUTH_SCHEMA = {
  relations: ["sociality_users", "sociality_sessions", "sociality_user_identity_badges"],
  columns: AUTH_COLUMNS,
};

export const SOCIALITY_FOLLOW_SCHEMA = {
  relations: ["sociality_users", "sociality_sessions", "sociality_user_identity_badges", "sociality_follows", "sociality_profile_field_privacy", "sociality_user_blocks", "sociality_follow_requests"],
  columns: {
    ...AUTH_COLUMNS,
    sociality_follows: ["follower_id", "following_id"],
    sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
    sociality_user_blocks: ["user_id", "blocked_user_id"],
    sociality_follow_requests: ["id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
  },
};

export const SOCIALITY_SEARCH_SCHEMA = {
  relations: ["sociality_users", "sociality_sessions", "sociality_user_identity_badges", "sociality_follows", "sociality_profile_field_privacy"],
  columns: { ...AUTH_COLUMNS, sociality_follows: ["follower_id", "following_id"], sociality_profile_field_privacy: ["user_id", "field_key", "visibility"] },
};

export const SOCIALITY_MESSAGE_SCHEMA = {
  relations: ["sociality_users", "sociality_sessions", "sociality_user_identity_badges", "sociality_conversations", "sociality_conversation_members", "sociality_messages", "sociality_user_blocks", "sociality_message_requests", "sociality_user_messaging_preferences", "sociality_profile_field_privacy", "sociality_follows"],
  columns: {
    ...AUTH_COLUMNS,
    sociality_conversations: ["id", "conversation_type", "created_at", "name", "description", "visibility", "created_by"],
    sociality_conversation_members: ["conversation_id", "user_id"],
    sociality_messages: ["id", "conversation_id", "sender_id", "content", "media_id", "created_at"],
    sociality_user_blocks: ["user_id", "blocked_user_id"],
    sociality_message_requests: ["id", "conversation_id", "requester_id", "recipient_id", "status", "created_at", "updated_at", "responded_at"],
    sociality_user_messaging_preferences: ["user_id", "allow_from"],
    sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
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
  return { ready: missingRelations.length === 0 && missingColumns.length === 0, missingRelations, missingColumns };
}

export function schemaUnavailable(json, details, feature) {
  return json({
    ok: false,
    error: `Le schéma SOCIALITY nécessaire à ${feature} est incomplet. Applique le correctif de base V70 puis relance le diagnostic.`,
    code: "SOCIALITY_CORE_SCHEMA_INCOMPLETE",
    feature,
    missingRelations: details.missingRelations,
    missingColumns: details.missingColumns,
    migrations: ["V35 Discover/stockage", "V30 conversations", "V51 confidentialité/messagerie", "V62 synchronisation du fil", "V69 comptes privés/demandes", "V70 compatibilité média de messagerie"],
  }, 503);
}
