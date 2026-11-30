import { db, json } from "../../../../../lib/server/sociality.js";
import { mediaResponse, readMediaRow, mediaSignatureMatches } from "../../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request, context) {
  const { mediaId: rawMediaId } = await context.params;
  const mediaId = String(rawMediaId || "");
  if (!/^[0-9a-f-]{36}$/i.test(mediaId)) return json({ ok: false, error: "Média introuvable." }, 404);
  try {
    return await db(async (client) => {
      const result = await client.query(
        `SELECT mime_type, media_data, size_bytes, storage_provider, storage_key, etag
           FROM sociality_profile_media WHERE id=$1 LIMIT 1`, [mediaId],
      );
      const row = result.rows[0];
      if (!row || !["image/jpeg", "image/png", "image/webp"].includes(row.mime_type)) return json({ ok: false, error: "Média introuvable." }, 404);
      const bytes = await readMediaRow(row, "media_data");
      if (!bytes || !mediaSignatureMatches(bytes, row.mime_type)) return json({ ok: false, error: "Le fichier du profil est absent, altéré ou ne correspond pas à son type MIME." }, 404);
      return mediaResponse(bytes, row.mime_type, { cache: "public, max-age=300, stale-while-revalidate=3600", etag: row.etag });
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_MEDIA_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : "Média momentanément indisponible." }, 503);
  }
}
