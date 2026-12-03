import { randomUUID } from 'node:crypto';
import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { hasPremiumVideoAccess } from '../../../../lib/server/sociality-video.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function inTransaction(client, callback) {
  await client.query('BEGIN');
  try {
    const result = await callback();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Requête JSON invalide.' }, 400); }
  const mediaId = String(body?.mediaId || '').trim();
  const mode = String(body?.mode || 'standard').trim().toLowerCase();
  if (!mediaId || mediaId.length > 160) return json({ ok: false, error: 'Identifiant média invalide.' }, 400);
  if (!['standard', 'premium'].includes(mode)) return json({ ok: false, error: 'Mode d’amélioration invalide.' }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      if (mode === 'premium' && !hasPremiumVideoAccess(user)) {
        return json({ ok: false, error: 'ALGO Pro est réservé aux comptes SOCIALITY Premium et aux administrateurs autorisés.' }, 403);
      }

      return await inTransaction(client, async () => {
        const media = await client.query(
          `SELECT m.id,m.owner_id::text AS owner_id,m.post_id::text AS post_id,m.storage_key,m.media_type,m.processing_status,
                  p.status AS post_status
             FROM public.sociality_post_media m JOIN public.sociality_posts p ON p.id::text=m.post_id::text
            WHERE m.id=$1 FOR UPDATE OF m`, [mediaId],
        );
        const row = media.rows[0];
        if (!row || row.media_type !== 'video' || row.owner_id !== String(user.id) || row.post_status !== 'published') {
          return json({ ok: false, error: 'Vidéo introuvable ou non autorisée.' }, 404);
        }
        if (!row.storage_key) return json({ ok: false, error: 'La vidéo originale n’est pas disponible dans le stockage objet.' }, 409);

        const active = await client.query(
          `SELECT id,status,mode,progress,stage FROM public.sociality_video_jobs
            WHERE media_id=$1 AND status IN ('queued','processing') ORDER BY created_at DESC LIMIT 1`, [mediaId],
        );
        if (active.rows[0]) return json({ ok: true, job: active.rows[0], alreadyQueued: true });

        const completed = await client.query(
          `SELECT id,status,mode,progress,stage,manifest_key FROM public.sociality_video_jobs
            WHERE media_id=$1 AND status='completed' ORDER BY created_at DESC LIMIT 1`, [mediaId],
        );
        if (completed.rows[0]?.mode === mode) return json({ ok: true, job: completed.rows[0], alreadyCompleted: true });

        const configured = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1");
        const engineSettings = configured.rows[0]?.settings || {};
        if (engineSettings.enabled === false) return json({ ok: false, error: 'Le moteur vidéo est temporairement désactivé par l’administration.' }, 503);
        if (mode === 'premium' && engineSettings.premiumEnabled === false) return json({ ok: false, error: 'ALGO Pro est temporairement désactivé par l’administration.' }, 503);
        const configuredAttempts = Number(engineSettings.maxAttempts);
        const maxAttempts = Number.isInteger(configuredAttempts) ? Math.max(1, Math.min(10, configuredAttempts)) : 3;
        const id = randomUUID();
        await client.query(
          `INSERT INTO public.sociality_video_jobs(id,media_id,post_id,owner_id,requested_by,mode,status,stage,max_attempts)
           VALUES($1,$2,$3,$4,$4,$5,'queued','queued',$6)`, [id, mediaId, row.post_id, row.owner_id, mode, maxAttempts],
        );
        await client.query("UPDATE public.sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1", [mediaId, id]);
        return json({ ok: true, job: { id, status: 'queued', mode, progress: 0, stage: 'queued' } }, 202);
      });
    });
  } catch (error) {
    console.error('SOCIALITY_VIDEO_ENHANCE_REQUEST_FAILED', { code: error?.code || 'UNKNOWN' });
    if (error?.code === '23505') return json({ ok: false, error: 'Un traitement vient d’être lancé pour cette vidéo. Actualise son état ALGO.' }, 409);
    return json({ ok: false, error: 'La demande ALGO vidéo n’a pas pu être enregistrée. Vérifie que la migration V48 est appliquée.', code: error?.code || 'VIDEO_QUEUE_UNAVAILABLE' }, 503);
  }
}
