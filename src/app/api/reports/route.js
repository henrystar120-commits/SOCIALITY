import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../lib/server/sociality-storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TARGET_TYPES = new Set(["account", "post", "video", "reel", "comment"]);
const REASONS = new Set(["spam", "harassment", "hate", "violence", "sexual", "misinformation", "impersonation", "copyright", "other"]);

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Signalement invalide." }, 400); }

  const targetType = String(body?.targetType || "post").trim().toLowerCase();
  const targetId = String(body?.targetId || "").trim().slice(0, 120);
  const reason = String(body?.reason || "").trim().toLowerCase();
  const details = String(body?.details || "").trim().slice(0, 1200);
  if (!TARGET_TYPES.has(targetType) || !targetId || !REASONS.has(reason)) {
    return json({ ok: false, error: "Choisis un motif et un contenu valides." }, 400);
  }

  try {
    return await db(async (client) => {
      const reporter = await currentUser(request, client);
      if (!reporter) return json({ ok: false, error: "Connecte-toi pour signaler ce contenu." }, 401);

      let exists = false;
      if (targetType === "account") {
        const result = await client.query("SELECT 1 FROM public.sociality_users WHERE id::text=$1 AND status <> 'banned' LIMIT 1", [targetId]);
        exists = result.rows.length > 0 && String(reporter.id) !== targetId;
      } else if (targetType === "comment") {
        const result = await client.query("SELECT author_id::text AS author_id FROM public.sociality_comments WHERE id::text=$1 LIMIT 1", [targetId]);
        exists = result.rows.length > 0 && String(result.rows[0].author_id) !== String(reporter.id);
      } else {
        // Video and Reel reports reference their parent post so moderation can
        // consistently remove the publication and all its media references.
        const result = await client.query("SELECT author_id::text AS author_id FROM public.sociality_posts WHERE id::text=$1 AND deleted_at IS NULL LIMIT 1", [targetId]);
        exists = result.rows.length > 0 && String(result.rows[0].author_id) !== String(reporter.id);
      }
      if (!exists) return json({ ok: false, error: "Le contenu signalé n'existe plus ou ne peut pas être signalé." }, 404);

      const recent = await client.query(
        `SELECT id FROM public.sociality_reports
          WHERE reporter_id=$1 AND target_type=$2 AND target_id=$3
            AND created_at>NOW()-INTERVAL '15 minutes'
          ORDER BY created_at DESC LIMIT 1`,
        [String(reporter.id), targetType, targetId],
      );
      if (recent.rows.length) return json({ ok: true, duplicate: true, reportId: recent.rows[0].id, message: "Ce contenu a déjà été signalé récemment." });

      const result = await client.query(
        `INSERT INTO public.sociality_reports(id,reporter_id,target_type,target_id,reason,details)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING id,created_at,status`,
        [randomUUID(), String(reporter.id), targetType, targetId, reason, details],
      );
      return json({ ok: true, report: { id: result.rows[0].id, createdAt: result.rows[0].created_at, status: result.rows[0].status } }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_REPORT_CREATE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Le signalement n'a pas pu être enregistré." }, 503);
  }
}
