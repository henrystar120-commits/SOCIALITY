import { currentUser, json, query, isAdmin } from '../../../../lib/social';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  if (!isAdmin(user)) return json({ ok: false, error: 'Accès réservé à l’administration.' }, 403);
  const url = new URL(request.url); const q = String(url.searchParams.get('q') || '').trim().slice(0,60);
  try {
    const result = await query(
      `SELECT id,username,email,display_name,avatar_url,role,status,is_verified,is_private,created_at,last_seen_at
         FROM users WHERE ($1='' OR username ILIKE '%'||$1||'%' OR email ILIKE '%'||$1||'%' OR display_name ILIKE '%'||$1||'%')
        ORDER BY created_at DESC LIMIT 100`, [q]);
    return json({ ok: true, users: result.rows });
  } catch { return json({ ok: false, error: 'Liste des membres indisponible.' }, 503); }
}
