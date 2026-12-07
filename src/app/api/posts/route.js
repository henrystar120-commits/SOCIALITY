import { randomUUID } from 'node:crypto';
import { currentUser, json, query, withTransaction, sameOrigin } from '../../../lib/social';
import { listFeed } from '../../../lib/feed';
import { UUID_RE } from '../../../lib/social';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  try {
    const posts = await listFeed(user.user_id || user.id, { limit: 30 });
    return json({ ok: true, posts });
  } catch {
    return json({ ok: false, error: 'Publications indisponibles.' }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  try {
    const body = await request.json();
    const content = String(body?.content || '').trim();
    const visibility = ['public','followers','private'].includes(body?.visibility) ? body.visibility : 'public';
    const mediaAssetIds = Array.isArray(body?.mediaAssetIds) ? [...new Set(body.mediaAssetIds.map(String))] : [];
    if (content.length > 5000 || mediaAssetIds.length > 10 || mediaAssetIds.some((id) => !UUID_RE.test(id))) return json({ ok: false, error: 'Publication invalide.' }, 400);
    if (!content && !mediaAssetIds.length) return json({ ok: false, error: 'Ajoute un texte ou un média.' }, 400);
    const postId = randomUUID();
    const created = await withTransaction(async (client) => {
      if (mediaAssetIds.length) {
        const owned = await client.query(
          `SELECT id,mime_type FROM media_assets WHERE id=ANY($1::uuid[]) AND owner_id=$2 AND status='ready' AND purpose='post'`,
          [mediaAssetIds, user.user_id || user.id],
        );
        if (owned.rows.length !== mediaAssetIds.length) throw Object.assign(new Error('Un média est invalide ou non confirmé.'), { status: 400 });
        await client.query(
          `INSERT INTO posts(id,author_id,content,visibility) VALUES($1,$2,$3,$4)`,
          [postId, user.user_id || user.id, content, visibility],
        );
        for (let index = 0; index < owned.rows.length; index += 1) {
          const asset = owned.rows.find((item) => item.id === mediaAssetIds[index]);
          const mediaType = asset.mime_type.startsWith('video/') ? 'video' : 'image';
          await client.query(
            `INSERT INTO post_media(post_id,media_type,url,position,media_asset_id) VALUES($1,$2,$3,$4,$5)`,
            [postId, mediaType, `/api/media/${asset.id}`, index, asset.id],
          );
        }
      } else {
        await client.query('INSERT INTO posts(id,author_id,content,visibility) VALUES($1,$2,$3,$4)', [postId, user.user_id || user.id, content, visibility]);
      }
      const result = await client.query('SELECT id,created_at FROM posts WHERE id=$1', [postId]);
      return result.rows[0];
    });
    const posts = await listFeed(user.user_id || user.id, { authorId: user.user_id || user.id, limit: 1 });
    return json({ ok: true, post: posts[0] || { id: created.id, createdAt: created.created_at } }, 201);
  } catch (error) {
    if (error.status) return json({ ok: false, error: error.message }, error.status);
    console.error('POST_CREATE_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Publication impossible. Vérifie le stockage et les migrations.' }, 503);
  }
}
