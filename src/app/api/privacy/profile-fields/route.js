import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { PROFILE_PRIVACY_FIELDS, PROFILE_VISIBILITIES, profilePrivacyPublicDefaults } from '../../../../lib/server/profile-privacy.js';
import { sameOriginRequest } from '../../../../lib/server/sociality-storage.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query(
        'SELECT field_key, visibility, updated_at FROM public.sociality_profile_field_privacy WHERE user_id=$1',
        [user.id],
      );
      const fields = profilePrivacyPublicDefaults();
      for (const row of result.rows) if (PROFILE_PRIVACY_FIELDS.includes(row.field_key)) fields[row.field_key] = row.visibility;
      return json({ ok: true, fields });
    });
  } catch (error) {
    console.error('SOCIALITY_PRIVACY_FIELDS_GET_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Paramètres de confidentialité indisponibles.' }, 503);
  }
}

export async function PATCH(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Paramètres invalides.' }, 400); }
  const requested = body?.fields;
  if (!requested || typeof requested !== 'object' || Array.isArray(requested)) return json({ ok: false, error: 'La liste des règles est invalide.' }, 400);
  const entries = Object.entries(requested).filter(([key]) => PROFILE_PRIVACY_FIELDS.includes(key));
  if (!entries.length || entries.some(([, value]) => !PROFILE_VISIBILITIES.includes(value))) return json({ ok: false, error: 'Une visibilité est invalide.' }, 400);
  if (entries.length > PROFILE_PRIVACY_FIELDS.length) return json({ ok: false, error: 'Trop de règles.' }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      await client.query('BEGIN');
      try {
        for (const [field, visibility] of entries) {
          await client.query(
            `INSERT INTO public.sociality_profile_field_privacy(user_id,field_key,visibility)
             VALUES($1,$2,$3)
             ON CONFLICT(user_id,field_key) DO UPDATE SET visibility=EXCLUDED.visibility,updated_at=NOW()`,
            [user.id, field, visibility],
          );
        }
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
      const result = await client.query('SELECT field_key,visibility FROM public.sociality_profile_field_privacy WHERE user_id=$1', [user.id]);
      const fields = profilePrivacyPublicDefaults();
      for (const row of result.rows) fields[row.field_key] = row.visibility;
      return json({ ok: true, fields });
    });
  } catch (error) {
    console.error('SOCIALITY_PRIVACY_FIELDS_PATCH_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Enregistrement des règles impossible.' }, 503);
  }
}
