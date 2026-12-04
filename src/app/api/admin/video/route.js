import { randomUUID } from 'node:crypto';
import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { normalizeSocialityRole, writeAdminAudit } from '../../../../lib/server/sociality-video.js';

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

const VIEW_ROLES = new Set(['admin', 'semi_admin', 'super_admin']);
const WRITE_ROLES = new Set(['admin', 'super_admin']);
const SETTINGS_ROLES = new Set(['super_admin']);

function safeInt(value, min, max) {
  const number = Number(value);
  return Number.isInteger(number) ? Math.max(min, Math.min(max, number)) : null;
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const role = normalizeSocialityRole(actor.role);
      if (!VIEW_ROLES.has(role)) return json({ ok: false, error: 'Accès réservé à l’administration.' }, 403);

      const [counts, recent, workers, settings, storage, audit, diagnostics] = await Promise.all([
        client.query(`SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status='queued')::int AS queued,
          COUNT(*) FILTER (WHERE status='processing')::int AS processing,
          COUNT(*) FILTER (WHERE status='completed')::int AS completed,
          COUNT(*) FILTER (WHERE status='failed')::int AS failed,
          COUNT(*) FILTER (WHERE status='cancelled')::int AS cancelled,
          COALESCE(AVG(EXTRACT(EPOCH FROM (completed_at-started_at))) FILTER (WHERE status='completed'),0)::int AS average_seconds,
          COALESCE(SUM((output_metadata->>'outputBytes')::bigint) FILTER (WHERE status='completed'),0)::bigint AS output_bytes
          FROM public.sociality_video_jobs`),
        client.query(`SELECT j.id,j.media_id,j.post_id,j.owner_id::text,j.mode,j.status,j.stage,j.progress,
            j.attempt_count,j.error_code,j.error_message,j.created_at,j.updated_at,j.source_metadata,j.output_metadata,j.manifest_key,
            m.file_name,m.mime_type,m.size_bytes AS source_bytes,m.processing_status
          FROM public.sociality_video_jobs j JOIN public.sociality_post_media m ON m.id=j.media_id
          ORDER BY j.created_at DESC LIMIT 60`),
        client.query(`SELECT worker_id,status,current_job_id,version,last_seen_at,details
          FROM public.sociality_video_workers ORDER BY last_seen_at DESC LIMIT 12`),
        client.query("SELECT settings,updated_at FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1"),
        client.query(`SELECT COALESCE(SUM(size_bytes),0)::bigint AS original_bytes,
          (SELECT COALESCE(SUM(size_bytes),0)::bigint FROM public.sociality_video_variants) AS derived_bytes
          FROM public.sociality_post_media WHERE media_type='video'`),
        client.query(`SELECT a.id,a.actor_id::text,a.actor_role,a.action,a.target_type,a.target_id,a.before_data,a.after_data,a.result,a.created_at,
             COALESCE(u.display_name,u.username,'Compte supprimé') AS actor_label
          FROM public.sociality_admin_audit a LEFT JOIN public.sociality_users u ON u.id::text=a.actor_id::text
          ORDER BY a.created_at DESC LIMIT 30`),
        client.query(`SELECT NOW() AS database_time, current_database() AS database_name,
          to_regclass('public.sociality_video_jobs') IS NOT NULL AS jobs_table_ready,
          to_regclass('public.sociality_video_variants') IS NOT NULL AS variants_table_ready,
          to_regclass('public.sociality_admin_audit') IS NOT NULL AS audit_table_ready`),
      ]);
      return json({
        ok: true,
        permissions: { canView: true, canManageJobs: WRITE_ROLES.has(role), canManageSettings: SETTINGS_ROLES.has(role) },
        metrics: counts.rows[0],
        jobs: recent.rows,
        workers: workers.rows.map((worker) => ({ ...worker, online: Date.now() - new Date(worker.last_seen_at).getTime() < 90_000 })),
        settings: settings.rows[0]?.settings || {},
        settingsUpdatedAt: settings.rows[0]?.updated_at || null,
        storage: storage.rows[0] || { original_bytes: 0, derived_bytes: 0 },
        audit: audit.rows,
        diagnostics: diagnostics.rows[0] || {},
      });
    });
  } catch (error) {
    console.error('SOCIALITY_ADMIN_VIDEO_READ_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Centre vidéo indisponible. Vérifie que la migration V48 est appliquée.', code: error?.code || 'ADMIN_VIDEO_UNAVAILABLE' }, 503);
  }
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Requête JSON invalide.' }, 400); }
  const action = String(body?.action || '').trim();
  const jobId = String(body?.jobId || '').trim();
  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const role = normalizeSocialityRole(actor.role);

      if (action === 'settings') {
        if (!SETTINGS_ROLES.has(role)) return json({ ok: false, error: 'Seul un super-administrateur peut modifier les limites globales du moteur.' }, 403);
        const maxOutputHeight = safeInt(body?.settings?.maxOutputHeight, 480, 2160);
        const segmentSeconds = safeInt(body?.settings?.segmentSeconds, 4, 10);
        const maxAttempts = safeInt(body?.settings?.maxAttempts, 1, 10);
        if (![480,720,1080,1440,2160].includes(maxOutputHeight) || segmentSeconds === null || maxAttempts === null) {
          return json({ ok: false, error: 'Paramètres vidéo invalides.' }, 400);
        }
        return await inTransaction(client, async () => {
          const previous = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' FOR UPDATE");
          const nextSettings = {
            ...(previous.rows[0]?.settings || {}),
            enabled: body?.settings?.enabled !== false,
            premiumEnabled: body?.settings?.premiumEnabled !== false,
            maxOutputHeight,
            segmentSeconds,
            maxAttempts,
          };
          await client.query(
            `INSERT INTO public.sociality_video_settings(settings_key,settings,updated_by,updated_at)
             VALUES('engine',$1::jsonb,$2,NOW())
             ON CONFLICT(settings_key) DO UPDATE SET settings=EXCLUDED.settings,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
            [JSON.stringify(nextSettings), String(actor.id)],
          );
          await writeAdminAudit(client, actor, 'video_settings_updated', 'video_engine', 'engine', previous.rows[0]?.settings || {}, nextSettings);
          return json({ ok: true, settings: nextSettings });
        });
      }

      if (!WRITE_ROLES.has(role)) return json({ ok: false, error: 'Les actions de traitement sont réservées aux administrateurs.' }, 403);

      if (action === 'enqueue_pending') {
        return await inTransaction(client, async () => {
          const candidates = await client.query(
            `SELECT m.id,m.post_id::text AS post_id,m.owner_id::text AS owner_id
               FROM public.sociality_post_media m
               JOIN public.sociality_posts p ON p.id::text=m.post_id::text
              WHERE p.status='published' AND m.media_type IN ('video','reel') AND m.storage_key IS NOT NULL
                AND COALESCE(m.processing_status,'not_requested') IN ('not_requested','failed','cancelled','ready','queued','processing')
                AND NOT EXISTS (SELECT 1 FROM public.sociality_video_jobs a WHERE a.media_id=m.id AND a.status IN ('queued','processing'))
                AND NOT EXISTS (SELECT 1 FROM public.sociality_video_jobs c WHERE c.media_id=m.id AND c.status='completed')
              ORDER BY m.created_at ASC LIMIT 10 FOR UPDATE OF m SKIP LOCKED`,
          );
          const settingsResult = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1");
          const configuredAttempts = Number(settingsResult.rows[0]?.settings?.maxAttempts);
          const maxAttempts = Number.isInteger(configuredAttempts) ? Math.max(1, Math.min(10, configuredAttempts)) : 3;
          const queuedIds = [];
          for (const media of candidates.rows) {
            const newJobId = randomUUID();
            await client.query(
              `INSERT INTO public.sociality_video_jobs(id,media_id,post_id,owner_id,requested_by,mode,status,stage,max_attempts)
               VALUES($1,$2,$3,$4,$5,'standard','queued','queued',$6)`,
              [newJobId, media.id, media.post_id, media.owner_id, String(actor.id), maxAttempts],
            );
            await client.query("UPDATE public.sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1", [media.id, newJobId]);
            queuedIds.push(newJobId);
          }
          await writeAdminAudit(client, actor, 'video_pending_batch_queued', 'video_engine', 'pending',
            { selected: candidates.rows.length }, { queued: queuedIds.length, jobIds: queuedIds, profile: 'standard-adaptive-1080p' });
          return json({ ok: true, queued: queuedIds.length, jobIds: queuedIds }, 202);
        });
      }

      if (!jobId || jobId.length > 160) return json({ ok: false, error: 'Identifiant de traitement invalide.' }, 400);

      return await inTransaction(client, async () => {
        const found = await client.query(
          'SELECT id,media_id,post_id,owner_id::text AS owner_id,status,mode,progress,stage,attempt_count FROM public.sociality_video_jobs WHERE id=$1 FOR UPDATE', [jobId],
        );
        const job = found.rows[0];
        if (!job) return json({ ok: false, error: 'Traitement introuvable.' }, 404);

        if (action === 'reprocess') {
          if (job.status !== 'completed') return json({ ok: false, error: 'Seules les vidéos déjà optimisées peuvent être ré-encodées.' }, 409);
          const media = await client.query(
            `SELECT id,storage_key,media_type FROM public.sociality_post_media WHERE id=$1 FOR UPDATE`,
            [job.media_id],
          );
          const source = media.rows[0];
          if (!source || source.media_type !== 'video' || !source.storage_key) {
            return json({ ok: false, error: 'Le fichier original de cette vidéo est introuvable.' }, 409);
          }
          const active = await client.query(
            `SELECT id FROM public.sociality_video_jobs WHERE media_id=$1 AND status IN ('queued','processing') LIMIT 1`,
            [job.media_id],
          );
          if (active.rows[0]) return json({ ok: false, error: 'Un traitement est déjà actif pour cette vidéo.' }, 409);
          const settingsResult = await client.query(
            `SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1`,
          );
          const maxAttempts = safeInt(settingsResult.rows[0]?.settings?.maxAttempts, 1, 10) || 3;
          const newJobId = randomUUID();
          const queued = await client.query(
            `INSERT INTO public.sociality_video_jobs(id,media_id,post_id,owner_id,requested_by,mode,status,stage,max_attempts)
             VALUES($1,$2,$3,$4,$5,'standard','queued','queued',$6)
             RETURNING id,status,mode,progress,stage`,
            [newJobId, job.media_id, job.post_id, job.owner_id, String(actor.id), maxAttempts],
          );
          await client.query(
            `UPDATE public.sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1`,
            [job.media_id, newJobId],
          );
          await writeAdminAudit(client, actor, 'video_job_reprocessed_lightweight', 'video_job', newJobId,
            { previousJobId: job.id, previousMode: job.mode, previousStatus: job.status },
            { status: 'queued', mode: 'standard', profile: 'adaptive-1080p-hd' });
          return json({ ok: true, job: queued.rows[0] }, 202);
        }

        if (action === 'retry') {
          if (!['failed','cancelled'].includes(job.status)) return json({ ok: false, error: 'Seuls les traitements échoués ou annulés peuvent être relancés.' }, 409);
          await client.query(
            `UPDATE public.sociality_video_jobs SET status='queued',stage='queued',progress=0,cancel_requested=FALSE,
              attempt_count=0,error_code=NULL,error_message=NULL,worker_id=NULL,locked_at=NULL,heartbeat_at=NULL,created_at=NOW(),updated_at=NOW()
             WHERE id=$1`, [jobId],
          );
          await client.query("UPDATE public.sociality_post_media SET processing_status='queued',active_video_job_id=$2 WHERE id=$1", [job.media_id, jobId]);
          await writeAdminAudit(client, actor, 'video_job_retried', 'video_job', jobId, job, { status: 'queued' });
          return json({ ok: true, status: 'queued' });
        }

        if (action === 'cancel') {
          if (!['queued','processing'].includes(job.status)) return json({ ok: false, error: 'Ce traitement n’est plus actif.' }, 409);
          if (job.status === 'queued') {
            await client.query("UPDATE public.sociality_video_jobs SET status='cancelled',stage='cancelled',progress=0,cancel_requested=TRUE,updated_at=NOW() WHERE id=$1", [jobId]);
            await client.query("UPDATE public.sociality_post_media SET processing_status='cancelled' WHERE id=$1 AND active_video_job_id=$2", [job.media_id, jobId]);
          } else {
            await client.query("UPDATE public.sociality_video_jobs SET cancel_requested=TRUE,stage='cancellation_requested',updated_at=NOW() WHERE id=$1", [jobId]);
          }
          await writeAdminAudit(client, actor, 'video_job_cancel_requested', 'video_job', jobId, job, { cancelRequested: true });
          return json({ ok: true, status: job.status === 'queued' ? 'cancelled' : 'cancellation_requested' });
        }
        return json({ ok: false, error: 'Commande administrative inconnue.' }, 400);
      });
    });
  } catch (error) {
    console.error('SOCIALITY_ADMIN_VIDEO_ACTION_FAILED', { action, code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'La commande vidéo n’a pas pu être exécutée.', code: error?.code || 'ADMIN_VIDEO_ACTION_FAILED' }, 503);
  }
}
