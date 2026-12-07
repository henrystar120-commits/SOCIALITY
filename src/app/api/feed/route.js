import { currentUser, json, UUID_RE } from '../../../lib/social';
import { listFeed } from '../../../lib/feed';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const url = new URL(request.url);
  const beforeRaw = url.searchParams.get('before');
  const before = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw).toISOString() : null;
  const beforeIdRaw = url.searchParams.get('beforeId');
  const beforeId = before && beforeIdRaw && UUID_RE.test(beforeIdRaw) ? beforeIdRaw : null;
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20));
  try {
    const posts = await listFeed(user.user_id || user.id, { before, beforeId, limit });
    const last = posts.at(-1);
    return json({ ok: true, posts, nextCursor: last ? { createdAt: last.createdAt, id: last.id } : null, hasMore: posts.length === limit });
  } catch (error) {
    console.error('FEED_READ_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Fil d’actualité indisponible. Applique les migrations SQL.' }, 503);
  }
}
