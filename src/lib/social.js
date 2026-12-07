import { NextResponse } from 'next/server';
import { getSession } from './auth';
import { query, withTransaction } from './db';
import { sameOrigin } from './http';
export { sameOrigin };

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function json(data, status = 200, headers = {}) {
  return NextResponse.json(data, { status, headers });
}

export async function currentUser() {
  return getSession();
}

export async function requireUser() {
  const user = await currentUser();
  return user || null;
}

export function isAdmin(user) {
  return ['admin', 'moderator'].includes(String(user?.role || '').toLowerCase());
}

export async function notify(client, recipientId, actorId, type, entityType, entityId, message = '') {
  if (!recipientId || String(recipientId) === String(actorId)) return;
  const settings = await client.query('SELECT settings FROM notification_preferences WHERE user_id=$1', [recipientId]).catch(() => ({ rows: [] }));
  const key = type === 'like' || type === 'share' ? 'likes' : type === 'comment' ? 'comments' : type === 'follow' || type === 'follow_request' ? 'follows' : type === 'message' ? 'messages' : 'stories';
  if (settings.rows[0]?.settings?.[key] === false) return;
  await client.query(
    `INSERT INTO notifications(user_id,actor_id,type,entity_type,entity_id,message)
     VALUES($1,$2,$3,$4,$5,$6)`,
    [recipientId, actorId || null, type, entityType || null, entityId || null, message || null],
  );
}

export async function canViewPost(client, postId, viewerId) {
  const { rows } = await client.query(
    `SELECT p.id,p.author_id,p.visibility
       FROM posts p JOIN users u ON u.id=p.author_id
      WHERE p.id=$1 AND p.deleted_at IS NULL AND u.status='active'
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_user_id=p.author_id)
                                                     OR (b.user_id=p.author_id AND b.blocked_user_id=$2))
        AND (p.author_id=$2 OR (p.visibility='public' AND (u.is_private=FALSE OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=p.author_id))) OR
             (p.visibility='followers' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=p.author_id)))
      LIMIT 1`, [postId, viewerId]);
  return rows[0] || null;
}

export async function canAccessMedia(client, assetId, userId) {
  const { rows } = await client.query('SELECT id,owner_id,storage_key,mime_type,size_bytes,status FROM media_assets WHERE id=$1', [assetId]);
  const asset = rows[0];
  if (!asset || asset.status !== 'ready') return null;
  if (String(asset.owner_id) === String(userId)) return asset;
  const profileMedia = await client.query(
    `SELECT u.id FROM users u WHERE u.status='active' AND (u.avatar_url=$1 OR u.cover_url=$1)
      AND (u.is_private=FALSE OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=u.id))
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_user_id=u.id) OR (b.user_id=u.id AND b.blocked_user_id=$2))
      LIMIT 1`,
    [`/api/media/${assetId}`, userId],
  );
  const [post, story, message] = await Promise.all([
    client.query(
      `SELECT p.id FROM post_media pm JOIN posts p ON p.id=pm.post_id JOIN users u ON u.id=p.author_id
        WHERE pm.media_asset_id=$1 AND p.deleted_at IS NULL AND u.status='active'
          AND ((p.visibility='public' AND (u.is_private=FALSE OR p.author_id=$2 OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=p.author_id))) OR (p.visibility='followers' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=p.author_id)))
          AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_user_id=p.author_id) OR (b.user_id=p.author_id AND b.blocked_user_id=$2)) LIMIT 1`, [assetId, userId]),
    client.query(
      `SELECT s.id FROM stories s JOIN users u ON u.id=s.author_id WHERE s.media_asset_id=$1 AND s.expires_at>NOW() AND u.status='active'
        AND (s.author_id=$2 OR (s.visibility='public' AND (u.is_private=FALSE OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=s.author_id))) OR (s.visibility='followers' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=$2 AND f.following_id=s.author_id)))
        AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=$2 AND b.blocked_user_id=s.author_id) OR (b.user_id=s.author_id AND b.blocked_user_id=$2)) LIMIT 1`, [assetId, userId]),
    client.query(
      `SELECT m.id FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id
        WHERE m.media_asset_id=$1 AND cm.user_id=$2 AND m.deleted_at IS NULL LIMIT 1`, [assetId, userId]),
  ]);
  return profileMedia.rows.length || post.rows.length || story.rows.length || message.rows.length ? asset : null;
}

export function safeError(error, fallback = 'Une erreur est survenue.') {
  if (error?.code === '23505') return json({ ok: false, error: 'Cet élément existe déjà.' }, 409);
  if (error?.code === '23503') return json({ ok: false, error: 'Référence invalide.' }, 400);
  console.error('SOCIALITY_API_ERROR', { code: error?.code || error?.name || 'UNKNOWN' });
  return json({ ok: false, error: fallback }, 500);
}

export { query, withTransaction };
