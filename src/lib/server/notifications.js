import { randomUUID } from "node:crypto";

const CATEGORY_BY_TYPE = Object.freeze({
  follow: "follows",
  follow_request: "follows",
  follow_accepted: "follows",
  reaction: "likes",
  comment: "comments",
  message: "messages",
});

const DEFAULT_SETTINGS = Object.freeze({
  likes: true,
  comments: true,
  follows: true,
  messages: true,
  groups: true,
});

function cleanPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const safe = {};
  for (const key of ["commentId", "conversationId", "requestId"]) {
    const raw = value[key];
    if (typeof raw === "string" && raw.length <= 128) safe[key] = raw;
  }
  return safe;
}

/**
 * Insert one in-app notification inside the caller's existing transaction.
 * Notification failures are logged but never roll back the primary social action.
 */
export async function createSocialityNotification(client, input = {}) {
  const recipientId = String(input.recipientId || "");
  const actorId = input.actorId == null ? null : String(input.actorId);
  const type = String(input.type || "");
  const targetType = String(input.targetType || "");
  const targetId = String(input.targetId || "");
  const category = CATEGORY_BY_TYPE[type];

  if (!recipientId || !targetId || !category || !["account", "post", "comment", "conversation"].includes(targetType)) return false;
  if (actorId && actorId === recipientId) return false;

  // All current callers invoke this helper inside a transaction. A savepoint
  // protects the main action if the notification schema is being deployed.
  let savepoint = false;
  try {
    await client.query("SAVEPOINT sociality_notification_write");
    savepoint = true;
    const preference = await client.query(
      "SELECT settings FROM public.sociality_notification_preferences WHERE user_id=$1 LIMIT 1",
      [recipientId],
    );
    const settings = { ...DEFAULT_SETTINGS, ...(preference.rows[0]?.settings || {}) };
    if (settings[category] === false) {
      await client.query("RELEASE SAVEPOINT sociality_notification_write");
      return false;
    }

    await client.query(
      `INSERT INTO public.sociality_notifications
         (id,recipient_id,actor_id,notification_type,target_type,target_id,payload,dedupe_key)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
       ON CONFLICT (recipient_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
      [randomUUID(), recipientId, actorId, type, targetType, targetId, JSON.stringify(cleanPayload(input.payload)), input.dedupeKey ? String(input.dedupeKey).slice(0, 180) : null],
    );
    await client.query("RELEASE SAVEPOINT sociality_notification_write");
    return true;
  } catch (error) {
    if (savepoint) {
      await client.query("ROLLBACK TO SAVEPOINT sociality_notification_write").catch(() => {});
      await client.query("RELEASE SAVEPOINT sociality_notification_write").catch(() => {});
    }
    console.warn("SOCIALITY_NOTIFICATION_CREATE_SKIPPED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      type,
    });
    return false;
  }
}

export function defaultNotificationSettings() {
  return { ...DEFAULT_SETTINGS };
}
