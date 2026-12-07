import { currentUser, json, query, sameOrigin } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function PATCH(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const actor = await currentUser(); if (!actor) return json({ ok: false, error: 'Connexion requise.' }, 401);
  if (!['admin','moderator'].includes(String(actor.role).toLowerCase())) return json({ ok: false, error: 'Accès réservé à l’administration.' }, 403);
  const { id } = await context.params; const body = await request.json().catch(() => ({}));
  const actorId = actor.user_id || actor.id;
  if (String(id) === String(actorId) && body.action === 'suspend') return json({ ok: false, error: 'Tu ne peux pas suspendre ton propre compte.' }, 400);
  try {
    let result;
    if (['suspend','activate'].includes(body.action)) {
      result = await query('UPDATE users SET status=$1,updated_at=NOW() WHERE id=$2 AND role<>\'admin\' RETURNING id,username,status', [body.action === 'suspend' ? 'suspended' : 'active',id]);
    } else if (body.action === 'set_role') {
      if (String(actor.role).toLowerCase() !== 'admin') return json({ ok: false, error: 'Seul un administrateur peut modifier les rôles.' }, 403);
      const role = String(body.role || 'user');
      if (!['user','moderator','admin'].includes(role)) return json({ ok: false, error: 'Rôle invalide.' }, 400);
      result = await query('UPDATE users SET role=$1,updated_at=NOW() WHERE id=$2 RETURNING id,username,role,status', [role,id]);
    } else return json({ ok: false, error: 'Action inconnue.' }, 400);
    if (!result.rows.length) return json({ ok: false, error: 'Membre introuvable ou action refusée.' }, 404);
    await query('INSERT INTO admin_audit_log(actor_id,action,target_type,target_id,details) VALUES($1,$2,\'user\',$3,$4::jsonb)', [actorId,body.action,id,JSON.stringify({ role: body.role || null })]);
    return json({ ok: true, user: result.rows[0] });
  } catch { return json({ ok: false, error: 'Modification du membre impossible.' }, 503); }
}
