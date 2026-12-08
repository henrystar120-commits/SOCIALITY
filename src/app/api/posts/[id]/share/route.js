import { randomUUID } from 'node:crypto';
import { db, json, currentUser } from '../../../../../lib/server/sociality.js';
import { sameOriginRequest } from '../../../../../lib/server/sociality-storage.js';
import { canonicalSocialityPostId } from "../../../../../lib/server/sociality-post-ids.js";

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const TARGETS = new Set(['copy_link', 'native_share', 'message']);

export async function POST(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  const { id: rawId } = await context.params;
  const id = canonicalSocialityPostId(rawId);
  let body;
  try { body = await request.json(); } catch { body = {}; }
  const target = TARGETS.has(body?.target) ? body.target : 'copy_link';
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
      await client.query('INSERT INTO public.sociality_post_shares(id,user_id,post_id,share_target) VALUES($1,$2,$3,$4)',
        [randomUUID(), user.id, post.rows[0].id, target]);
      const count = await client.query('SELECT COUNT(*)::int AS count FROM public.sociality_post_shares WHERE post_id=$1', [post.rows[0].id]);
      return json({ ok: true, shared: true, shares: Number(count.rows[0]?.count || 0) }, 201);
    });
  } catch (error) {
    console.error('SOCIALITY_POST_SHARE_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Enregistrement du partage impossible.' }, 503);
  }
}
