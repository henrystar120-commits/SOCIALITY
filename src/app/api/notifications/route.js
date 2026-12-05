import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../lib/server/sociality-storage.js";
import { defaultNotificationSettings } from "../../../lib/server/notifications.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_SETTINGS = new Set(["likes", "comments", "follows", "messages", "groups"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const url = new URL(request.url);
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 25));
      const beforeRaw = url.searchParams.get("before");
      const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw).toISOString() : null;
      const [items, unread, preferences] = await Promise.all([
        client.query(
          `SELECT n.id,n.notification_type,n.target_type,n.target_id,n.payload,n.created_at,n.read_at,
                  a.id::text AS actor_id,a.username AS actor_username,a.display_name AS actor_display_name,a.avatar_url AS actor_avatar_url
             FROM public.sociality_notifications n
             LEFT JOIN public.sociality_users a ON a.id::text=n.actor_id AND a.status='active'
            WHERE n.recipient_id=$1 AND ($2::timestamptz IS NULL OR n.created_at<$2::timestamptz)
            ORDER BY n.created_at DESC LIMIT $3`,
          [String(user.id), before, limit],
        ),
        client.query("SELECT COUNT(*)::int AS total FROM public.sociality_notifications WHERE recipient_id=$1 AND read_at IS NULL", [String(user.id)]),
        client.query("SELECT settings FROM public.sociality_notification_preferences WHERE user_id=$1 LIMIT 1", [String(user.id)]),
      ]);

      const actorPrivacy = await getProfilePrivacyContexts(client, user.id, items.rows.map((row) => row.actor_id).filter(Boolean));
      return json({
        ok: true,
        notifications: items.rows.map((row) => {
          const privacy = row.actor_id ? actorPrivacy.get(String(row.actor_id)) : null;
          const actor = row.actor_id ? (privacy ? redactProfilePerson({ id: row.actor_id, username: row.actor_username, display_name: row.actor_display_name, avatar_url: row.actor_avatar_url }, privacy) : null) : null;
          return {
          id: String(row.id),
          type: row.notification_type,
          targetType: row.target_type,
          targetId: row.target_id,
          payload: row.payload && typeof row.payload === "object" ? row.payload : {},
          createdAt: row.created_at,
          readAt: row.read_at,
          actor: actor ? {
            id: String(row.actor_id),
            username: actor.username || "membre_prive",
            displayName: actor.display_name || actor.username || "Membre SOCIALITY",
            avatarUrl: actor.avatar_url || "",
          } : null,
        };}),
        unreadCount: Number(unread.rows[0]?.total || 0),
        preferences: { ...defaultNotificationSettings(), ...(preferences.rows[0]?.settings || {}) },
        hasMore: items.rows.length === limit,
      });
    });
  } catch (error) {
    console.error("SOCIALITY_NOTIFICATIONS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Centre de notifications indisponible. Vérifie la migration V71." }, 503);
  }
}

export async function PATCH(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Action de notification invalide." }, 400); }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const userId = String(user.id);
      const action = String(body?.action || "");

      if (action === "preferences") {
        const incoming = body?.settings;
        if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return json({ ok: false, error: "Préférences invalides." }, 400);
        const settings = {};
        for (const [key, value] of Object.entries(incoming)) {
          if (!ALLOWED_SETTINGS.has(key) || typeof value !== "boolean") return json({ ok: false, error: "Une préférence de notification est invalide." }, 400);
          settings[key] = value;
        }
        if (!Object.keys(settings).length) return json({ ok: false, error: "Aucune préférence à enregistrer." }, 400);
        const result = await client.query(
          `INSERT INTO public.sociality_notification_preferences(user_id,settings)
           VALUES($1,$2::jsonb)
           ON CONFLICT(user_id) DO UPDATE
             SET settings=public.sociality_notification_preferences.settings || EXCLUDED.settings,updated_at=NOW()
           RETURNING settings`,
          [userId, JSON.stringify(settings)],
        );
        return json({ ok: true, preferences: { ...defaultNotificationSettings(), ...(result.rows[0]?.settings || {}) } });
      }

      if (action === "read_all") {
        const result = await client.query(
          "UPDATE public.sociality_notifications SET read_at=NOW() WHERE recipient_id=$1 AND read_at IS NULL",
          [userId],
        );
        return json({ ok: true, updated: result.rowCount || 0, unreadCount: 0 });
      }

      if (action === "read") {
        const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String).filter((id) => UUID_PATTERN.test(id)))].slice(0, 50) : [];
        if (!ids.length) return json({ ok: false, error: "Sélection de notifications invalide." }, 400);
        const result = await client.query(
          "UPDATE public.sociality_notifications SET read_at=COALESCE(read_at,NOW()) WHERE recipient_id=$1 AND id=ANY($2::uuid[])",
          [userId, ids],
        );
        return json({ ok: true, updated: result.rowCount || 0 });
      }

      return json({ ok: false, error: "Action de notification inconnue." }, 400);
    });
  } catch (error) {
    console.error("SOCIALITY_NOTIFICATIONS_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Modification des notifications impossible." }, 503);
  }
}

export async function DELETE(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Suppression invalide." }, 400); }
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      if (body?.action === "clear_read") {
        const result = await client.query("DELETE FROM public.sociality_notifications WHERE recipient_id=$1 AND read_at IS NOT NULL", [String(user.id)]);
        return json({ ok: true, deleted: result.rowCount || 0 });
      }
      const id = String(body?.id || "");
      if (!UUID_PATTERN.test(id)) return json({ ok: false, error: "Notification invalide." }, 400);
      const result = await client.query("DELETE FROM public.sociality_notifications WHERE recipient_id=$1 AND id=$2::uuid", [String(user.id), id]);
      return json({ ok: true, deleted: result.rowCount || 0 });
    });
  } catch (error) {
    console.error("SOCIALITY_NOTIFICATIONS_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression de la notification impossible." }, 503);
  }
}
