import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { sameOriginRequest } from '../../../../lib/server/sociality-storage.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const ALLOWED = new Set(['everyone', 'followers', 'friends', 'nobody']);

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query('SELECT allow_from FROM public.sociality_user_messaging_preferences WHERE user_id=$1', [user.id]);
      return json({ ok: true, allowFrom: result.rows[0]?.allow_from || 'everyone' });
    });
  } catch (error) {
    console.error('SOCIALITY_MESSAGING_PRIVACY_GET_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Préférences de messagerie indisponibles.' }, 503);
  }
}

export async function PATCH(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Paramètre invalide.' }, 400); }
  const allowFrom = String(body?.allowFrom || '');
  if (!ALLOWED.has(allowFrom)) return json({ ok: false, error: 'Règle de contact invalide.' }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      await client.query(
        `INSERT INTO public.sociality_user_messaging_preferences(user_id,allow_from)
         VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET allow_from=EXCLUDED.allow_from,updated_at=NOW()`,
        [user.id, allowFrom],
      );
      return json({ ok: true, allowFrom });
    });
  } catch (error) {
    console.error('SOCIALITY_MESSAGING_PRIVACY_PATCH_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Modification des préférences impossible.' }, 503);
  }
}
