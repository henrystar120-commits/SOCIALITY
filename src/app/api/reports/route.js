import { currentUser, json, query, sameOrigin } from '../../../lib/social';
export const dynamic = 'force-dynamic';
const TYPES = new Set(['user','post','comment','message']);
export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const body = await request.json().catch(() => ({}));
  const targetType = String(body.targetType || '');
  const targetId = String(body.targetId || '');
  const reason = String(body.reason || '').trim().slice(0,100);
  const details = String(body.details || '').trim().slice(0,1000);
  if (!TYPES.has(targetType) || !reason) return json({ ok: false, error: 'Signalement invalide.' }, 400);
  try {
    const table = { user: 'users', post: 'posts', comment: 'comments', message: 'messages' }[targetType];
    const target = await query(`SELECT id FROM ${table} WHERE id=$1 ${targetType === 'post' || targetType === 'comment' || targetType === 'message' ? 'AND deleted_at IS NULL' : ''}`, [targetId]);
    if (!target.rows.length) return json({ ok: false, error: 'Contenu introuvable.' }, 404);
    const existing = await query("SELECT id FROM reports WHERE reporter_id=$1 AND target_type=$2 AND target_id=$3 AND status='pending'", [user.user_id || user.id,targetType,targetId]);
    if (existing.rows.length) return json({ ok: true, duplicate: true });
    const inserted = await query('INSERT INTO reports(reporter_id,target_type,target_id,reason,details) VALUES($1,$2,$3,$4,$5) RETURNING id', [user.user_id || user.id,targetType,targetId,reason,details]);
    return json({ ok: true, reportId: inserted.rows[0].id }, 201);
  } catch { return json({ ok: false, error: 'Signalement impossible.' }, 503); }
}
