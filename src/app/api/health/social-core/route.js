import { db, json } from "../../../../lib/server/sociality.js";
import {
  SOCIALITY_AUTH_SCHEMA,
  SOCIALITY_FOLLOW_SCHEMA,
  SOCIALITY_MESSAGE_SCHEMA,
  inspectSocialitySchema,
} from "../../../../lib/server/sociality-core-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DISCOVER_SCHEMA = {
  relations: ["sociality_posts", "sociality_post_media", "sociality_reactions", "sociality_comments", "sociality_follows", "sociality_profile_field_privacy", "sociality_close_friends", "sociality_discover_hidden_posts", "sociality_stories", "sociality_story_highlights"],
  columns: {
    sociality_posts: ["id", "author_id", "status", "visibility", "created_at", "deleted_at"],
    sociality_reactions: ["post_id", "user_id", "reaction", "created_at"],
    sociality_comments: ["id", "post_id", "author_id", "content", "created_at"],
    sociality_follows: ["follower_id", "following_id"],
    sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
    sociality_discover_hidden_posts: ["user_id", "post_id", "created_at"],
  },
};

export async function GET() {
  try {
    return await db(async (client) => {
      const [auth, follows, messaging, discover] = await Promise.all([
        inspectSocialitySchema(client, SOCIALITY_AUTH_SCHEMA),
        inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA),
        inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA),
        inspectSocialitySchema(client, DISCOVER_SCHEMA),
      ]);
      const ready = auth.ready && follows.ready && messaging.ready && discover.ready;
      const result = { ok: ready, ready, database: "connected", checkedAt: new Date().toISOString(), features: { authentication: auth, follows, messaging, discover } };
      return json(result, ready ? 200 : 503);
    });
  } catch (error) {
    console.error("SOCIALITY_CORE_HEALTH_FAILED", { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null });
    return json({ ok: false, ready: false, database: "unavailable", error: "Le diagnostic du socle SOCIALITY est momentanément indisponible.", diagnostic: { code: error?.code || "UNKNOWN", relation: error?.table || null, column: error?.column || null } }, 503);
  }
}
