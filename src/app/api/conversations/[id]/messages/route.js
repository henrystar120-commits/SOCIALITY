import { randomUUID } from 'node:crypto';
import { currentUser, json, query, withTransaction, sameOrigin, notify, UUID_RE } from '../../../../../lib/social';
export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const member = await query('SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2', [id,user.user_id || user.id]);
    if (!member.rows.length) return json({ ok: false, error: 'Conversation introuvable.' }, 404);
    const url = new URL(request.url);
    const before = url.searchParams.get('before');
    const result = await query(
      `SELECT m.id,m.content,m.media_url,m.media_asset_id,m.media_type,m.created_at,m.edited_at,m.sender_id,
              u.username,u.display_name,u.avatar_url
         FROM messages m JOIN users u ON u.id=m.sender_id
        WHERE m.conversation_id=$1 AND m.deleted_at IS NULL AND ($2::timestamptz IS NULL OR m.created_at<$2::timestamptz)
        ORDER BY m.created_at DESC LIMIT 60`, [id,before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null]);
    await query('UPDATE conversation_members SET last_read_at=NOW() WHERE conversation_id=$1 AND user_id=$2', [id,user.user_id || user.id]);
    return json({ ok: true, messages: result.rows.reverse().map((m) => ({ ...m, mediaUrl: m.media_asset_id ? `/api/media/${m.media_asset_id}` : m.media_url })) });
  } catch { return json({ ok: false, error: 'Messages indisponibles.' }, 503); }
}

export async function POST(request, context) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser(); if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  const { id } = await context.params;
  try {
    const body = await request.json();
    const content = String(body?.content || '').trim();
    const mediaAssetId = body?.mediaAssetId ? String(body.mediaAssetId) : null;
    if (content.length > 5000 || (!content && !mediaAssetId) || (mediaAssetId && !UUID_RE.test(mediaAssetId))) return json({ ok: false, error: 'Message invalide.' }, 400);
    const message = await withTransaction(async (client) => {
      const members = await client.query('SELECT user_id FROM conversation_members WHERE conversation_id=$1', [id]);
      if (!members.rows.some((row) => String(row.user_id) === String(user.user_id || user.id))) return null;
      const blocked = await client.query('SELECT 1 FROM blocks WHERE (user_id=$1 AND blocked_user_id=ANY($2::uuid[])) OR (blocked_user_id=$1 AND user_id=ANY($2::uuid[])) LIMIT 1', [user.user_id || user.id,members.rows.map((row)=>row.user_id)]);
      if (blocked.rows.length) throw Object.assign(new Error('Envoi désactivé entre ces comptes.'), { status: 403 });
      let mediaType = null;
      if (mediaAssetId) {
        const media = await client.query("SELECT id,mime_type FROM media_assets WHERE id=$1 AND owner_id=$2 AND status='ready' AND purpose='message'", [mediaAssetId,user.user_id || user.id]);
        if (!media.rows.length) throw Object.assign(new Error('Média de message non confirmé.'), { status: 400 });
        mediaType = media.rows[0].mime_type.split('/')[0];
      }
      const messageId = randomUUID();
      const result = await client.query(
        `INSERT INTO messages(id,conversation_id,sender_id,content,media_url,media_type,media_asset_id)
         VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,content,media_type,created_at,sender_id`,
        [messageId,id,user.user_id || user.id,content || null,mediaAssetId ? `/api/media/${mediaAssetId}` : null,mediaType,mediaAssetId]);
      await client.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [id]);
      for (const member of members.rows) {
        if (String(member.user_id) !== String(user.user_id || user.id)) await notify(client,member.user_id,user.user_id || user.id,'message','conversation',id,'vous a envoyé un message.');
      }
      return result.rows[0];
    });
    if (!message) return json({ ok: false, error: 'Conversation introuvable.' }, 404);
    return json({ ok: true, message }, 201);
  } catch (error) { return json({ ok: false, error: error.message || 'Envoi du message impossible.' }, error.status || 503); }
}
