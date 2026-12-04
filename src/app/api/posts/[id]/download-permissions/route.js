import { db, json, currentUser } from '../../../../../lib/server/sociality.js';
import { sameOriginRequest } from '../../../../../lib/server/sociality-storage.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Paramètres invalides.' }, 400); }
  if (typeof body?.downloadAllowed !== 'boolean' || typeof body?.premiumNoWatermarkAllowed !== 'boolean') {
    return json({ ok: false, error: 'Choisis explicitement les deux autorisations.' }, 400);
  }
  if (body.premiumNoWatermarkAllowed && !body.downloadAllowed) {
    return json({ ok: false, error: 'Le téléchargement doit être autorisé avant de permettre l’export Premium sans filigrane.' }, 400);
  }
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const privileged = ['admin','semi_admin','semi-admin','super_admin','super-admin'].includes(String(user.role || '').toLowerCase());
      const premium = ['premium','pro'].includes(String(user.subscription_tier || '').toLowerCase()) || privileged;
      if (body.premiumNoWatermarkAllowed && !premium) {
        return json({ ok: false, error: 'Cette autorisation est réservée aux créateurs Premium et aux comptes administratifs autorisés.' }, 403);
      }
      const updated = await client.query(
        `UPDATE public.sociality_posts
            SET download_allowed=$3,premium_no_watermark_allowed=$4
          WHERE id::text=$1 AND author_id::text=$2 AND status='published'
          RETURNING id,download_allowed,premium_no_watermark_allowed`,
        [String(id), String(user.id), body.downloadAllowed, body.premiumNoWatermarkAllowed],
      );
      if (!updated.rows.length) return json({ ok: false, error: 'Publication introuvable ou non propriétaire.' }, 404);
      return json({ ok: true, permissions: updated.rows[0] });
    });
  } catch (error) {
    console.error('SOCIALITY_DOWNLOAD_PERMISSIONS_PATCH_FAILED', { code: error?.code || 'UNKNOWN', column: error?.column || null });
    const schemaMissing = error?.code === '42703' && ['download_allowed','premium_no_watermark_allowed'].includes(String(error?.column || ''));
    return json({
      ok: false,
      error: schemaMissing
        ? 'Le schéma de publication est incomplet. Exécute la migration V56 dans Neon, puis réessaie.'
        : 'Les autorisations de téléchargement ne peuvent pas être modifiées.',
      code: schemaMissing ? 'SOCIALITY_PUBLICATION_SCHEMA_REQUIRED' : (error?.code || 'DOWNLOAD_PERMISSION_UPDATE_FAILED'),
    }, 503);
  }
}
