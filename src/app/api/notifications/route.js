import { currentUser, json, query, sameOrigin } from '../../../lib/social';
export const dynamic = 'force-dynamic';
const DEFAULTS = { likes: true, comments: true, follows: true, messages: true, stories: true };

export async function GET(request) {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 25));
  try {
    const [items, unread, prefs] = await Promise.all([
      query(`SELECT n.id,n.type,n.entity_type,n.entity_id,n.message,n.is_read,n.created_at,
                    a.id AS actor_id,a.username,a.display_name,a.avatar_url
               FROM notifications n LEFT JOIN users a ON a.id=n.actor_id
              WHERE n.user_id=$1 ORDER BY n.created_at DESC LIMIT $2`, [user.user_id || user.id,limit]),
      query('SELECT COUNT(*)::int AS total FROM notifications WHERE user_id=$1 AND is_read=FALSE', [user.user_id || user.id]),
      query('SELECT settings FROM notification_preferences WHERE user_id=$1', [user.user_id || user.id]),
    ]);
    return json({ ok: true, notifications: items.rows, unreadCount: unread.rows[0].total, preferences: { ...DEFAULTS, ...(prefs.rows[0]?.settings || {}) } });
  } catch { return json({ ok: false, error: 'Notifications indisponibles.' }, 503); }
}

export async function PATCH(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const body = await request.json().catch(() => ({}));
  const userId = user.user_id || user.id;
  try {
    if (body.action === 'read_all') {
      const result = await query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1 AND is_read=FALSE', [userId]);
      return json({ ok: true, updated: result.rowCount });
    }
    if (body.action === 'read') {
      const ids = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [];
      if (!ids.length) return json({ ok: false, error: 'Sélection vide.' }, 400);
      const result = await query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1 AND id=ANY($2::uuid[])', [userId,ids]);
      return json({ ok: true, updated: result.rowCount });
    }
    if (body.action === 'preferences') {
      const incoming = body.settings;
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming) || Object.entries(incoming).some(([k,v]) => !(k in DEFAULTS) || typeof v !== 'boolean')) return json({ ok: false, error: 'Préférences invalides.' }, 400);
      const result = await query(
        `INSERT INTO notification_preferences(user_id,settings) VALUES($1,$2::jsonb)
         ON CONFLICT(user_id) DO UPDATE SET settings=notification_preferences.settings || EXCLUDED.settings,updated_at=NOW() RETURNING settings`,
        [userId,JSON.stringify(incoming)]);
      return json({ ok: true, preferences: { ...DEFAULTS, ...result.rows[0].settings } });
    }
    return json({ ok: false, error: 'Action inconnue.' }, 400);
  } catch { return json({ ok: false, error: 'Modification impossible.' }, 503); }
}

export async function DELETE(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const body = await request.json().catch(() => ({}));
  try {
    const result = body.action === 'clear_read'
      ? await query('DELETE FROM notifications WHERE user_id=$1 AND is_read=TRUE', [user.user_id || user.id])
      : await query('DELETE FROM notifications WHERE user_id=$1 AND id=$2', [user.user_id || user.id,body.id]);
    return json({ ok: true, deleted: result.rowCount });
  } catch { return json({ ok: false, error: 'Suppression impossible.' }, 503); }
}
