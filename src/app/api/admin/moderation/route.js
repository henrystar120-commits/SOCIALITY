import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { normalizeSocialityRole, writeAdminAudit } from "../../../../lib/server/sociality-video.js";
import { sameOriginRequest } from "../../../../lib/server/sociality-storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VIEW_ROLES = new Set(["admin", "semi_admin", "super_admin"]);
const roleRank = (role) => ({ user: 0, semi_admin: 1, admin: 2, super_admin: 3 }[normalizeSocialityRole(role)] ?? 0);
const iso = (value) => value ? new Date(value).toISOString() : null;

async function inTransaction(client, callback) {
  await client.query("BEGIN");
  try {
    const result = await callback();
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: "Connexion requise." }, 401);
      const role = normalizeSocialityRole(actor.role);
      if (!VIEW_ROLES.has(role)) return json({ ok: false, error: "Accès réservé à l'administration." }, 403);

      const [summaryResult, reportsResult, sanctionsResult] = await Promise.all([
        client.query(`SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status='pending')::int AS pending,
          COUNT(*) FILTER (WHERE status='reviewing')::int AS reviewing,
          COUNT(*) FILTER (WHERE status='resolved')::int AS resolved,
          COUNT(*) FILTER (WHERE status='dismissed')::int AS dismissed
          FROM public.sociality_reports`),
        client.query(`SELECT r.id,r.reporter_id,r.target_type,r.target_id,r.reason,r.details,r.status,
              r.created_at,r.reviewed_at,r.resolution_note,
              COALESCE(reporter.display_name,reporter.username,'Compte supprimé') AS reporter_name,
              reporter.username AS reporter_username,
              COALESCE(target.display_name,target.username,
                CASE WHEN r.target_type='comment' THEN 'Commentaire' ELSE 'Contenu indisponible' END) AS target_name,
              target.username AS target_username,
              COALESCE(p.content,c.content,'') AS target_excerpt,
              p.author_id::text AS post_author_id,
              c.author_id::text AS comment_author_id
          FROM public.sociality_reports r
          LEFT JOIN public.sociality_users reporter ON reporter.id::text=r.reporter_id
          LEFT JOIN public.sociality_posts p ON r.target_type IN ('post','video','reel') AND p.id::text=r.target_id
          LEFT JOIN public.sociality_comments c ON r.target_type='comment' AND c.id::text=r.target_id
          LEFT JOIN public.sociality_users target ON target.id::text=CASE
            WHEN r.target_type='account' THEN r.target_id
            WHEN r.target_type='comment' THEN c.author_id::text
            ELSE p.author_id::text END
          ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,
                   r.created_at DESC LIMIT 150`),
        client.query(`SELECT s.id,s.user_id,s.action,s.reason,s.created_by,s.created_at,s.expires_at,s.revoked_at,
              u.username,u.display_name
          FROM public.sociality_moderation_sanctions s
          LEFT JOIN public.sociality_users u ON u.id::text=s.user_id
          ORDER BY s.created_at DESC LIMIT 50`),
      ]);
      return json({
        ok: true,
        permissions: { canView: true, canRemoveContent: true, canSanction: roleRank(role) >= 2 },
        summary: summaryResult.rows[0] || {},
        reports: reportsResult.rows.map((row) => ({
          id: row.id, reporterId: row.reporter_id, reporterName: row.reporter_name,
          reporterUsername: row.reporter_username, targetType: row.target_type, targetId: row.target_id,
          targetName: row.target_name, targetUsername: row.target_username,
          excerpt: String(row.target_excerpt || "").slice(0, 300), targetOwnerId: row.target_type === "account" ? row.target_id : row.target_type === "comment" ? row.comment_author_id : row.post_author_id,
          reason: row.reason, details: row.details, status: row.status,
          createdAt: iso(row.created_at), reviewedAt: iso(row.reviewed_at), resolutionNote: row.resolution_note,
        })),
        sanctions: sanctionsResult.rows.map((row) => ({ id: row.id, userId: row.user_id, username: row.username, displayName: row.display_name, action: row.action, reason: row.reason, createdBy: row.created_by, createdAt: iso(row.created_at), expiresAt: iso(row.expires_at), revokedAt: iso(row.revoked_at) })),
        generatedAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_ADMIN_MODERATION_GET_FAILED", { code: error?.code || "UNKNOWN", relation: error?.table || null });
    return json({ ok: false, error: "Le centre de modération est indisponible. Vérifie la migration V69." }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Commande invalide." }, 400); }
  const action = String(body?.action || "").trim().toLowerCase();
  const reportId = String(body?.reportId || "").trim();
  const targetUserId = String(body?.targetUserId || "").trim();
  const postId = String(body?.postId || "").trim();
  const reason = String(body?.reason || "").trim().slice(0, 500);

  if (!["resolve_report", "dismiss_report", "remove_content", "remove_post", "suspend_user", "ban_user", "restore_user"].includes(action)) {
    return json({ ok: false, error: "Action de modération inconnue." }, 400);
  }
  if (["resolve_report", "dismiss_report", "remove_content"].includes(action) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reportId)) {
    return json({ ok: false, error: "Signalement invalide." }, 400);
  }
  if (action === "remove_post" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(postId)) {
    return json({ ok: false, error: "Publication invalide." }, 400);
  }
  if (["suspend_user", "ban_user", "restore_user"].includes(action) && (!targetUserId || targetUserId.length > 120)) {
    return json({ ok: false, error: "Compte ciblé invalide." }, 400);
  }
  if (["suspend_user", "ban_user"].includes(action) && reason.length < 5) {
    return json({ ok: false, error: "Ajoute un motif administratif de cinq caractères minimum." }, 400);
  }

  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: "Connexion requise." }, 401);
      const actorRole = normalizeSocialityRole(actor.role);
      if (!VIEW_ROLES.has(actorRole)) return json({ ok: false, error: "Accès réservé à l'administration." }, 403);

      return await inTransaction(client, async () => {
        if (action === "remove_post") {
          const found = await client.query(
            `SELECT id::text AS id,author_id::text AS author_id,status,deleted_at
               FROM public.sociality_posts WHERE id::text=$1 FOR UPDATE`,
            [postId],
          );
          const post = found.rows[0];
          if (!post || post.deleted_at) return json({ ok: false, error: "Publication déjà retirée ou introuvable." }, 404);
          const removed = await client.query(
            `UPDATE public.sociality_posts SET deleted_at=NOW(),deleted_by=$2
              WHERE id::text=$1 AND deleted_at IS NULL RETURNING id::text`,
            [postId, String(actor.id)],
          );
          if (!removed.rows.length) return json({ ok: false, error: "La publication n'a pas pu être retirée." }, 409);
          await client.query(
            `UPDATE public.sociality_video_jobs SET cancel_requested=TRUE,
              status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END,
              stage=CASE WHEN status='queued' THEN 'cancelled' ELSE stage END,updated_at=NOW()
             WHERE post_id=$1 AND status IN ('queued','processing')`,
            [postId],
          );
          await writeAdminAudit(client, actor, "remove_post", "post", postId,
            { authorId: post.author_id, status: post.status },
            { status: "removed", reason: String(body?.note || "Retrait administratif direct.").slice(0, 500) });
          return json({ ok: true, action, status: "removed" });
        }
        if (["resolve_report", "dismiss_report", "remove_content"].includes(action)) {
          const found = await client.query(
            `SELECT id,target_type,target_id,status FROM public.sociality_reports WHERE id=$1::uuid FOR UPDATE`,
            [reportId],
          );
          const report = found.rows[0];
          if (!report) return json({ ok: false, error: "Signalement introuvable." }, 404);
          if (action === "remove_content") {
            if (actorRole === "semi_admin" && report.target_type === "account") return json({ ok: false, error: "Les semi-administrateurs ne peuvent pas supprimer ni sanctionner un compte." }, 403);
            if (["post", "video", "reel"].includes(report.target_type)) {
              const removed = await client.query(
                `UPDATE public.sociality_posts SET deleted_at=COALESCE(deleted_at,NOW()),deleted_by=$2
                  WHERE id::text=$1 AND deleted_at IS NULL RETURNING id::text`,
                [report.target_id, String(actor.id)],
              );
              if (!removed.rows.length) return json({ ok: false, error: "La publication est déjà supprimée ou introuvable." }, 404);
              await client.query(
                `UPDATE public.sociality_video_jobs SET cancel_requested=TRUE,status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END,
                  stage=CASE WHEN status='queued' THEN 'cancelled' ELSE stage END,updated_at=NOW()
                 WHERE post_id=$1 AND status IN ('queued','processing')`, [report.target_id],
              );
            } else if (report.target_type === "comment") {
              const removed = await client.query(
                `UPDATE public.sociality_comments SET moderation_hidden=TRUE WHERE id::text=$1 RETURNING id::text`,
                [report.target_id],
              );
              if (!removed.rows.length) return json({ ok: false, error: "Le commentaire est introuvable." }, 404);
            } else {
              return json({ ok: false, error: "Un signalement de compte doit être traité depuis une action de suspension ou de bannissement." }, 400);
            }
          }
          const status = action === "dismiss_report" ? "dismissed" : "resolved";
          await client.query(
            `UPDATE public.sociality_reports SET status=$2,reviewed_by=$3,reviewed_at=NOW(),updated_at=NOW(),resolution_note=$4 WHERE id=$1::uuid`,
            [reportId, status, String(actor.id), action === "remove_content" ? "Contenu retiré par la modération." : String(body?.note || "").slice(0, 500)],
          );
          await writeAdminAudit(client, actor, action, "report", reportId, { targetType: report.target_type, targetId: report.target_id, status: report.status }, { status, reason });
          return json({ ok: true, action, status });
        }

        // Sanctions are limited to admin/super-admin and never apply upward or to self.
        if (roleRank(actorRole) < 2) return json({ ok: false, error: "Seuls les administrateurs peuvent appliquer ou lever une sanction." }, 403);
        if (String(actor.id) === targetUserId) return json({ ok: false, error: "Tu ne peux pas sanctionner ton propre compte." }, 400);
        const targetResult = await client.query(
          `SELECT id::text AS id,role,status,suspended_until,username FROM public.sociality_users WHERE id::text=$1 FOR UPDATE`,
          [targetUserId],
        );
        const target = targetResult.rows[0];
        if (!target) return json({ ok: false, error: "Compte introuvable." }, 404);
        if (roleRank(actorRole) <= roleRank(target.role)) return json({ ok: false, error: "Tu ne peux pas sanctionner un compte de rang égal ou supérieur au tien." }, 403);

        if (action === "suspend_user" || action === "ban_user") {
          const hours = action === "suspend_user" ? Math.max(1, Math.min(720, Math.floor(Number(body?.durationHours) || 24))) : null;
          const updated = await client.query(
            `UPDATE public.sociality_users SET status=$2,suspended_until=CASE WHEN $3::int IS NULL THEN NULL ELSE NOW()+($3::int*INTERVAL '1 hour') END,updated_at=NOW()
              WHERE id::text=$1 RETURNING status,suspended_until`,
            [targetUserId, action === "ban_user" ? "banned" : "suspended", hours],
          );
          await client.query("DELETE FROM public.sociality_sessions WHERE user_id::text=$1", [targetUserId]);
          await client.query(
            `INSERT INTO public.sociality_moderation_sanctions(id,user_id,action,reason,created_by,expires_at,metadata)
             VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`,
            [randomUUID(), targetUserId, action === "ban_user" ? "ban" : "suspend", reason, String(actor.id), updated.rows[0].suspended_until, JSON.stringify({ targetUsername: target.username, durationHours: hours })],
          );
          await writeAdminAudit(client, actor, action, "user", targetUserId,
            { status: target.status, suspendedUntil: iso(target.suspended_until) },
            { status: updated.rows[0].status, suspendedUntil: iso(updated.rows[0].suspended_until), reason });
          return json({ ok: true, action, status: updated.rows[0].status, suspendedUntil: iso(updated.rows[0].suspended_until) });
        }

        if (action === "restore_user") {
          const updated = await client.query(
            `UPDATE public.sociality_users SET status='active',suspended_until=NULL,updated_at=NOW()
              WHERE id::text=$1 AND status IN ('suspended','banned') RETURNING status`,
            [targetUserId],
          );
          if (!updated.rows.length) return json({ ok: false, error: "Ce compte n'est pas suspendu ou banni." }, 409);
          await client.query(
            `UPDATE public.sociality_moderation_sanctions SET revoked_by=$2,revoked_at=NOW()
              WHERE user_id=$1 AND revoked_at IS NULL`,
            [targetUserId, String(actor.id)],
          );
          await writeAdminAudit(client, actor, "restore_user", "user", targetUserId,
            { status: target.status }, { status: "active", reason: String(body?.note || "Réactivation administrative.").slice(0, 500) });
          return json({ ok: true, action, status: "active" });
        }
        return json({ ok: false, error: "Action non traitée." }, 400);
      });
    });
  } catch (error) {
    console.error("SOCIALITY_ADMIN_MODERATION_POST_FAILED", { code: error?.code || "UNKNOWN", relation: error?.table || null });
    return json({ ok: false, error: "La commande de modération a échoué. Vérifie le schéma V69." }, 503);
  }
}
