import { currentUser, json, query, isAdmin } from '../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function GET() {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  if (!isAdmin(user)) return json({ ok: false, error: 'Accès réservé à l’administration.' }, 403);
  try {
    const result = await query(
      `SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM users WHERE status='active') AS active_users,
        (SELECT COUNT(*)::int FROM posts WHERE deleted_at IS NULL) AS posts,
        (SELECT COUNT(*)::int FROM comments WHERE deleted_at IS NULL) AS comments,
        (SELECT COUNT(*)::int FROM reactions) AS reactions,
        (SELECT COUNT(*)::int FROM stories WHERE expires_at>NOW()) AS active_stories,
        (SELECT COUNT(*)::int FROM messages WHERE deleted_at IS NULL) AS messages,
        (SELECT COUNT(*)::int FROM reports WHERE status='pending') AS pending_reports,
        (SELECT COUNT(*)::int FROM users WHERE created_at>=NOW()-INTERVAL '7 days') AS new_users_7d,
        (SELECT COUNT(*)::int FROM posts WHERE created_at>=NOW()-INTERVAL '7 days' AND deleted_at IS NULL) AS new_posts_7d`);
    const recent = await query('SELECT id,username,display_name,role,status,created_at FROM users ORDER BY created_at DESC LIMIT 8');
    const reports = await query(
      `SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at,u.username AS reporter_username
         FROM reports r JOIN users u ON u.id=r.reporter_id ORDER BY r.created_at DESC LIMIT 8`);
    return json({ ok: true, summary: result.rows[0], recentUsers: recent.rows, recentReports: reports.rows, actor: { username: user.username, role: user.role } });
  } catch { return json({ ok: false, error: 'Tableau de bord indisponible. Applique les migrations.' }, 503); }
}
