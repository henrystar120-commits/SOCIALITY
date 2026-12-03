import { db, json, currentUser } from '../../../../../lib/server/sociality.js';
import { hasPremiumVideoAccess, normalizeSocialityRole } from '../../../../../lib/server/sociality-video.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { jobId } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query(
        `SELECT j.id,j.media_id,j.mode,j.status,j.stage,j.progress,j.source_metadata,j.output_metadata,
                j.error_code,j.error_message,j.created_at,j.updated_at,j.completed_at,
                (j.owner_id::text=$2 OR $3=TRUE) AS can_view
           FROM public.sociality_video_jobs j WHERE j.id=$1 LIMIT 1`,
        [String(jobId), String(user.id), ['admin','semi_admin','super_admin'].includes(normalizeSocialityRole(user.role))],
      );
      const job = result.rows[0];
      if (!job || !job.can_view) return json({ ok: false, error: 'Traitement introuvable.' }, 404);
      delete job.can_view;
      if (!['admin','super_admin'].includes(normalizeSocialityRole(user.role))) delete job.error_message;
      return json({ ok: true, job });
    });
  } catch (error) {
    console.error('SOCIALITY_VIDEO_JOB_READ_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'État du traitement vidéo momentanément indisponible.' }, 503);
  }
}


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

export async function POST(request, context) {
  const { jobId } = await context.params;
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Requête JSON invalide.' }, 400); }
  if (body?.action !== 'retry') return json({ ok: false, error: 'Commande inconnue.' }, 400);
  if (!String(jobId || '').trim() || String(jobId).length > 160) return json({ ok: false, error: 'Identifiant de traitement invalide.' }, 400);

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      return await inTransaction(client, async () => {
        const found = await client.query(
          `SELECT j.id,j.media_id,j.owner_id::text AS owner_id,j.status,j.mode,m.storage_key
             FROM public.sociality_video_jobs j
             JOIN public.sociality_post_media m ON m.id=j.media_id
            WHERE j.id=$1 AND j.owner_id::text=$2
            FOR UPDATE OF j,m`,
          [String(jobId), String(user.id)],
        );
        const job = found.rows[0];
        if (!job) return json({ ok: false, error: 'Traitement introuvable.' }, 404);
        if (!['failed','cancelled'].includes(job.status)) {
          return json({ ok: false, error: 'Seuls les traitements échoués ou annulés peuvent être relancés.' }, 409);
        }
        if (!job.storage_key) return json({ ok: false, error: 'La vidéo originale n’est plus disponible.' }, 409);
        if (job.mode === 'premium' && !hasPremiumVideoAccess(user)) {
          return json({ ok: false, error: 'La relance ALGO Pro nécessite un accès SOCIALITY Premium actif.' }, 403);
        }
        const active = await client.query(
          `SELECT id FROM public.sociality_video_jobs
            WHERE media_id=$1 AND status IN ('queued','processing') AND id<>$2 LIMIT 1`,
          [job.media_id, job.id],
        );
        if (active.rows[0]) return json({ ok: false, error: 'Un autre traitement est déjà actif pour cette vidéo.' }, 409);
        await client.query(
          `UPDATE public.sociality_video_jobs
              SET status='queued',stage='queued',progress=0,cancel_requested=FALSE,
                  attempt_count=0,error_code=NULL,error_message=NULL,worker_id=NULL,
                  locked_at=NULL,heartbeat_at=NULL,requested_by=$2,created_at=NOW(),updated_at=NOW()
            WHERE id=$1`,
          [job.id, String(user.id)],
        );
        await client.query(
          `UPDATE public.sociality_post_media
              SET processing_status='queued',active_video_job_id=$2
            WHERE id=$1`,
          [job.media_id, job.id],
        );
        return json({ ok: true, job: { id: job.id, status: 'queued', mode: job.mode, progress: 0, stage: 'queued' } }, 202);
      });
    });
  } catch (error) {
    if (error?.code === '23505') return json({ ok: false, error: 'Un traitement vient d’être lancé pour cette vidéo.' }, 409);
    console.error('SOCIALITY_VIDEO_JOB_RETRY_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Le traitement n’a pas pu être remis en file.' }, 503);
  }
}
