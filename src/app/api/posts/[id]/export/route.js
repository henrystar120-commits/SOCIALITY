import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../../lib/server/sociality-storage.js";
import { canonicalSocialityPostId } from "../../../../../lib/server/sociality-post-ids.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Demande d'export invalide." }, 400); }
  const mediaId = String(body?.mediaId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(mediaId)) return json({ ok: false, error: "Identifiant média invalide." }, 400);
  const { id: rawPostId } = await context.params;
  const postId = canonicalSocialityPostId(rawPostId);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT p.id AS post_id,p.author_id,p.visibility,p.download_allowed,p.premium_no_watermark_allowed,
                owner.username AS creator_username,
                m.id AS media_id,m.storage_key,m.mime_type,m.media_type,m.size_bytes,m.processing_status
           FROM public.sociality_posts p
           JOIN public.sociality_users owner ON owner.id=p.author_id
           JOIN public.sociality_post_media m ON m.post_id=p.id::text
          WHERE p.id::text=$1 AND m.id::text=$2 AND p.status='published' AND p.deleted_at IS NULL AND owner.status='active'
            AND (p.author_id::text=$3 OR p.visibility='public'
              OR (p.visibility='followers' AND EXISTS (
                SELECT 1 FROM public.sociality_follows f WHERE f.follower_id::text=$3 AND f.following_id::text=p.author_id::text))
              OR (p.visibility='close_friends' AND EXISTS (
                SELECT 1 FROM public.sociality_close_friends cf WHERE cf.owner_id::text=p.author_id::text AND cf.friend_id::text=$3)))
          LIMIT 1`, [String(postId), mediaId, String(user.id)]);
      const item = result.rows[0];
      if (!item) return json({ ok: false, error: "Vidéo introuvable ou inaccessible." }, 404);
      const isOwner = String(item.author_id) === String(user.id);
      if (!isOwner && item.download_allowed !== true) {
        return json({ ok: false, error: "Le créateur n'autorise pas le téléchargement de cette publication." }, 403);
      }
      if (!String(item.media_type || "").toLowerCase().includes("video") && !String(item.mime_type || "").toLowerCase().startsWith("video/")) {
        return json({ ok: false, error: "Ce média n'est pas une vidéo exportable." }, 415);
      }
      if (!item.storage_key || !String(item.storage_key).startsWith(`posts/${item.author_id}/${item.post_id}/`)) {
        return json({ ok: false, error: "La source vidéo ne possède pas de clé de stockage vérifiable." }, 409);
      }
      const existing = await client.query(
        `SELECT id,status,watermark FROM public.sociality_media_export_jobs
          WHERE user_id=$1 AND media_id=$2 AND status IN ('queued','processing')
          ORDER BY created_at DESC LIMIT 1`, [user.id, item.media_id]);
      if (existing.rows[0]) return json({ ok: true, job: existing.rows[0], reused: true }, 200);

      const requesterPremium = ["premium", "pro"].includes(String(user.subscription_tier || "").toLowerCase());
      const noWatermarkAllowed = requesterPremium && item.premium_no_watermark_allowed === true;
      const jobId = randomUUID();
      const created = await client.query(
        `INSERT INTO public.sociality_media_export_jobs(id,user_id,post_id,media_id,status,watermark)
         VALUES($1,$2,$3,$4,'queued',$5)
         RETURNING id,status,watermark,created_at`,
        [jobId, user.id, item.post_id, item.media_id, !noWatermarkAllowed]);
      return json({ ok: true, job: created.rows[0], watermark: !noWatermarkAllowed,
        notice: "L'export est placé dans la file. La vidéo originale n'est jamais modifiée." }, 202);
    });
  } catch (error) {
    console.error("SOCIALITY_MEDIA_EXPORT_CREATE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Impossible de préparer cet export. Vérifie la migration V51 et le stockage média." }, 503);
  }
}
