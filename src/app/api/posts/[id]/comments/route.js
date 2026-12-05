import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../../lib/server/sociality-storage.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../../../lib/server/profile-privacy.js";
import { createSocialityNotification } from "../../../../../lib/server/notifications.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function visiblePost(client, postId, viewerId) {
  const result = await client.query(
    `SELECT p.id,p.author_id FROM public.sociality_posts p JOIN public.sociality_users u ON u.id=p.author_id
      WHERE p.id::text=$1 AND p.status='published' AND p.deleted_at IS NULL
        AND (COALESCE(u.is_private,FALSE)=FALSE OR p.author_id::text=$2
          OR ($2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows accepted_private_follow WHERE accepted_private_follow.follower_id::text=$2 AND accepted_private_follow.following_id::text=p.author_id::text)))
        AND (p.visibility='public' OR p.author_id::text=$2
          OR (p.visibility='followers' AND $2<>'' AND EXISTS (SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=p.author_id::text))
          OR (p.visibility='close_friends' AND $2<>'' AND EXISTS (SELECT 1 FROM public.sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$2)))
      LIMIT 1`, [String(postId), String(viewerId || "")]);
  return result.rows[0] || null;
}

export async function GET(request, context) {
  try {
    const { id } = await context.params;
    return await db(async (client) => {
      const viewer = await currentUser(request, client).catch(() => null);
      if (!await visiblePost(client, id, viewer?.id || "")) return json({ ok: false, error: "Publication introuvable ou inaccessible." }, 404);
      const result = await client.query(
        `SELECT c.id,c.post_id,c.author_id,c.parent_comment_id,c.content,c.created_at,
                u.username,u.display_name,u.avatar_url
           FROM public.sociality_comments c
           JOIN public.sociality_users u ON u.id=c.author_id
          WHERE c.post_id=$1 AND u.status='active' AND COALESCE(c.moderation_hidden,FALSE)=FALSE
          ORDER BY c.created_at ASC LIMIT 100`, [id]);
      const privacyByAuthor = await getProfilePrivacyContexts(client, viewer?.id || null, result.rows.map((row) => row.author_id));
      const comments = result.rows.map((row) => {
        const privacy = privacyByAuthor.get(String(row.author_id));
        if (!privacy) return row;
        const safeAuthor = redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, privacy);
        return { ...row, username: safeAuthor.username, display_name: safeAuthor.display_name, avatar_url: safeAuthor.avatar_url };
      });
      return json({ ok: true, comments });
    });
  } catch (error) {
    console.error('SOCIALITY_COMMENTS_GET_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: "Commentaires indisponibles." }, 503);
  }
}

export async function POST(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  try {
    const { id } = await context.params;
    const body = await request.json();
    const content = String(body?.content || "").trim();
    const parentCommentId = body?.parentCommentId ? String(body.parentCommentId) : null;
    if (!content || content.length > 2000 || (parentCommentId && !/^[a-z0-9_-]{1,128}$/i.test(parentCommentId))) return json({ ok: false, error: "Commentaire invalide." }, 400);
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const post = await visiblePost(client, id, user.id);
      if (!post) return json({ ok: false, error: "Publication introuvable ou inaccessible." }, 404);
      if (parentCommentId) {
        const parent = await client.query(
          `SELECT id FROM public.sociality_comments WHERE id::text=$1 AND post_id::text=$2 AND parent_comment_id IS NULL LIMIT 1`,
          [parentCommentId, String(id)]);
        if (!parent.rows.length) return json({ ok: false, error: "Commentaire parent introuvable ou réponse imbriquée non autorisée." }, 404);
      }
      await client.query("BEGIN");
      try {
        const commentId = randomUUID();
        const result = await client.query(
          `INSERT INTO public.sociality_comments(id,post_id,author_id,parent_comment_id,content)
           VALUES($1,$2,$3,$4,$5) RETURNING *`, [commentId, id, user.id, parentCommentId, content]);
        await createSocialityNotification(client, {
          recipientId: String(post.author_id), actorId: String(user.id), type: "comment",
          targetType: "post", targetId: String(id), payload: { commentId }, dedupeKey: `comment:${commentId}`,
        });
        await client.query("COMMIT");
        return json({ ok: true, comment: result.rows[0] }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error('SOCIALITY_COMMENT_CREATE_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: "Commentaire impossible." }, 503);
  }
}
