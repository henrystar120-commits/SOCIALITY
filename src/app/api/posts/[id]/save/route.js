import { db, json, currentUser } from '../../../../../lib/server/sociality.js';
import { sameOriginRequest } from '../../../../../lib/server/sociality-storage.js';
import { canonicalSocialityPostId } from "../../../../../lib/server/sociality-post-ids.js";

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  const { id: rawId } = await context.params;
  const id = canonicalSocialityPostId(rawId);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const post = await client.query(
        `SELECT p.id FROM public.sociality_posts p WHERE p.id::text=$1 AND p.status='published' AND p.deleted_at IS NULL
          AND (p.author_id::text=$2 OR p.visibility='public'
            OR (p.visibility='followers' AND EXISTS (SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
            OR (p.visibility='close_friends' AND EXISTS (SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))`,
        [String(id), String(user.id)]);
      if (!post.rows.length) return json({ ok: false, error: 'Publication introuvable ou inaccessible.' }, 404);

      await client.query('BEGIN');
      try {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
          [`sociality:save:${post.rows[0].id}`, `sociality:user:${user.id}`]);
        const existing = await client.query(
          'SELECT 1 FROM public.sociality_post_saves WHERE user_id=$1 AND post_id=$2 LIMIT 1',
          [user.id, post.rows[0].id]);
        if (existing.rows.length) {
          await client.query('DELETE FROM public.sociality_post_saves WHERE user_id=$1 AND post_id=$2', [user.id, post.rows[0].id]);
          await client.query('COMMIT');
          return json({ ok: true, saved: false });
        }
        await client.query('INSERT INTO public.sociality_post_saves(user_id,post_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [user.id, post.rows[0].id]);
        await client.query('COMMIT');
        return json({ ok: true, saved: true });
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    });
  } catch (error) {
    console.error('SOCIALITY_POST_SAVE_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Enregistrement du favori impossible.' }, 503);
  }
}
