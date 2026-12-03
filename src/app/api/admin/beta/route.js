import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { normalizeSocialityRole, writeAdminAudit } from '../../../../lib/server/sociality-video.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const VIEW_ROLES = new Set(['admin', 'semi_admin', 'super_admin']);
const MANAGE_ROLES = new Set(['admin', 'super_admin']);
const STATUSES = new Set(['new', 'in_progress', 'resolved', 'closed']);

function iso(value) { return value ? new Date(value).toISOString() : null; }
function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}
async function inTransaction(client, callback) {
  await client.query('BEGIN');
  try { const result = await callback(); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const role = normalizeSocialityRole(actor.role);
      if (!VIEW_ROLES.has(role)) return json({ ok: false, error: 'Accès réservé à l’administration SOCIALITY.' }, 403);

      const [summaryResult, rowsResult, accountsResult, videoResult] = await Promise.all([
        client.query(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE status IN ('new','in_progress'))::int AS open,
                  COUNT(*) FILTER (WHERE status='resolved')::int AS resolved,
                  COUNT(*) FILTER (WHERE impact='blocking' AND status IN ('new','in_progress'))::int AS blocking,
                  COUNT(DISTINCT user_id)::int AS contributors,
                  COUNT(*) FILTER (WHERE category='video')::int AS video,
                  COUNT(*) FILTER (WHERE category='connection')::int AS connection,
                  COUNT(*) FILTER (WHERE category='display')::int AS display,
                  COUNT(*) FILTER (WHERE category='bug')::int AS bug,
                  COUNT(*) FILTER (WHERE category='idea')::int AS idea,
                  COUNT(*) FILTER (WHERE category='other')::int AS other
             FROM public.sociality_beta_feedback`,
        ),
        client.query(
          `SELECT f.id,f.user_id,f.category,f.impact,f.message,f.app_version,f.page_path,
                  f.status,f.reviewed_by,f.reviewed_at,f.created_at,f.updated_at,
                  COALESCE(u.username,'compte indisponible') AS username,
                  COALESCE(u.display_name,u.username,'Compte indisponible') AS display_name
             FROM public.sociality_beta_feedback f
             LEFT JOIN public.sociality_users u ON u.id::text=f.user_id
            ORDER BY CASE WHEN f.impact='blocking' AND f.status IN ('new','in_progress') THEN 0 ELSE 1 END,
                     f.created_at DESC LIMIT 100`,
        ),
        client.query(`SELECT COUNT(*)::int AS total,
                             COUNT(*) FILTER (WHERE created_at >= NOW()-INTERVAL '7 days')::int AS new_7d
                        FROM public.sociality_users WHERE status='active'`),
        client.query(`SELECT COUNT(*)::int AS total,
                             COUNT(*) FILTER (WHERE status='queued')::int AS queued,
                             COUNT(*) FILTER (WHERE status='processing')::int AS processing,
                             COUNT(*) FILTER (WHERE status='failed')::int AS failed,
                             COUNT(*) FILTER (WHERE status='completed')::int AS completed
                        FROM public.sociality_video_jobs`),
      ]);
      const summary = summaryResult.rows[0] || {};
      const accounts = accountsResult.rows[0] || {};
      const video = videoResult.rows[0] || {};
      return json({
        ok: true,
        permissions: { canView: true, canManage: MANAGE_ROLES.has(role) },
        summary: {
          feedback: Number(summary.total || 0), open: Number(summary.open || 0),
          resolved: Number(summary.resolved || 0), blocking: Number(summary.blocking || 0),
          contributors: Number(summary.contributors || 0), activeAccounts: Number(accounts.total || 0),
          newAccounts7d: Number(accounts.new_7d || 0), video: Number(summary.video || 0),
          connection: Number(summary.connection || 0), display: Number(summary.display || 0),
          bug: Number(summary.bug || 0), idea: Number(summary.idea || 0), other: Number(summary.other || 0),
          videoJobs: Number(video.total || 0), videoQueued: Number(video.queued || 0),
          videoProcessing: Number(video.processing || 0), videoFailed: Number(video.failed || 0),
          videoCompleted: Number(video.completed || 0),
        },
        feedback: rowsResult.rows.map((row) => ({
          id: row.id, userId: row.user_id, username: row.username, displayName: row.display_name,
          category: row.category, impact: row.impact, message: row.message,
          appVersion: row.app_version, pagePath: row.page_path, status: row.status,
          reviewedBy: row.reviewed_by, reviewedAt: iso(row.reviewed_at),
          createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
        })),
        generatedAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error('SOCIALITY_ADMIN_BETA_GET_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Les données BETA sont indisponibles. Vérifie la migration V49.' }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine de requête non autorisée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Requête JSON invalide.' }, 400); }
  try {
    const feedbackId = String(body?.feedbackId || '').trim();
    const status = String(body?.status || '').trim().toLowerCase();
    if (!feedbackId || feedbackId.length > 80 || !STATUSES.has(status)) {
      return json({ ok: false, error: 'Commande de suivi invalide.' }, 400);
    }
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: 'Connexion requise.' }, 401);
      if (!MANAGE_ROLES.has(normalizeSocialityRole(actor.role))) return json({ ok: false, error: 'Commande réservée aux administrateurs autorisés.' }, 403);
      return await inTransaction(client, async () => {
        const beforeResult = await client.query(
          `SELECT id,status,impact,category FROM public.sociality_beta_feedback WHERE id=$1 LIMIT 1 FOR UPDATE`, [feedbackId],
        );
        const before = beforeResult.rows[0];
        if (!before) return json({ ok: false, error: 'Retour BETA introuvable.' }, 404);
        const updatedResult = await client.query(
          `UPDATE public.sociality_beta_feedback SET status=$2,reviewed_by=$3,reviewed_at=NOW(),updated_at=NOW()
            WHERE id=$1 RETURNING id,status,updated_at`,
          [feedbackId, status, String(actor.id)],
        );
        const updated = updatedResult.rows[0];
        await writeAdminAudit(client, actor, 'beta_feedback_status_changed', 'beta_feedback', feedbackId,
          { status: before.status }, { status: updated.status });
        return json({ ok: true, feedback: { id: updated.id, status: updated.status, updatedAt: iso(updated.updated_at) } });
      });
    });
  } catch (error) {
    console.error('SOCIALITY_ADMIN_BETA_POST_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'La mise à jour du retour BETA a échoué.' }, 503);
  }
}
