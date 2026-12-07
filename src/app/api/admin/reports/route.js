import { currentUser, json, query, sameOrigin, isAdmin } from '../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function GET() {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  if (!isAdmin(user)) return json({ ok: false, error: 'Accès réservé à l’administration.' }, 403);
  try {
    const result = await query(
      `SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at,
              u.username AS reporter_username
         FROM reports r JOIN users u ON u.id=r.reporter_id ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 200`);
    return json({ ok: true, reports: result.rows });
  } catch { return json({ ok: false, error: 'Signalements indisponibles.' }, 503); }
}
export async function PATCH(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  if (!isAdmin(user)) return json({ ok: false, error: 'Accès réservé à l’administration.' }, 403);
  const body = await request.json().catch(() => ({}));
  if (!['reviewed','resolved','dismissed','pending'].includes(body.status)) return json({ ok: false, error: 'Statut invalide.' }, 400);
  try {
    const result = await query('UPDATE reports SET status=$1 WHERE id=$2 RETURNING id,status', [body.status,body.id]);
    if (!result.rows.length) return json({ ok: false, error: 'Signalement introuvable.' }, 404);
    await query('INSERT INTO admin_audit_log(actor_id,action,target_type,target_id,details) VALUES($1,\'report_status\',\'report\',$2,$3::jsonb)', [user.user_id || user.id,body.id,JSON.stringify({ status: body.status })]);
    return json({ ok: true, report: result.rows[0] });
  } catch { return json({ ok: false, error: 'Mise à jour du signalement impossible.' }, 503); }
}
