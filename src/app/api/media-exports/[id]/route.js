import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { createPresignedMediaDownload } from "../../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return json({ ok: false, error: "Identifiant d'export invalide." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT id,status,watermark,object_key,size_bytes,error_code,error_message,created_at,updated_at,completed_at
           FROM public.sociality_media_export_jobs WHERE id=$1 AND user_id=$2 LIMIT 1`, [id, user.id]);
      const job = result.rows[0];
      if (!job) return json({ ok: false, error: "Export introuvable." }, 404);
      let download = null;
      if (job.status === "completed" && job.object_key) {
        download = await createPresignedMediaDownload({ key: job.object_key, expiresIn: 300 });
      }
      return json({ ok: true, job: { ...job, downloadUrl: download?.url || null, downloadExpiresIn: download?.expiresIn || null } });
    });
  } catch (error) {
    console.error("SOCIALITY_MEDIA_EXPORT_READ_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "État de l'export indisponible." }, 503);
  }
}
