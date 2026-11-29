import { db, json } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { mediaId: rawMediaId } = await context.params;
  const mediaId = String(rawMediaId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mediaId)) {
    return json({ ok: false, error: "Média introuvable." }, 404);
  }
  try {
    return await db(async (client) => {
      const result = await client.query(
        `SELECT mime_type, media_data, size_bytes
           FROM sociality_profile_media
          WHERE id = $1
          LIMIT 1`,
        [mediaId],
      );
      const row = result.rows[0];
      if (!row || !(row.media_data instanceof Uint8Array) || row.media_data.byteLength !== Number(row.size_bytes)) {
        return json({ ok: false, error: "Média introuvable." }, 404);
      }
      const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
      if (!allowed.has(row.mime_type)) return json({ ok: false, error: "Type de média invalide." }, 415);
      const payload = new Uint8Array(row.media_data);
      return new Response(payload, {
        status: 200,
        headers: {
          "Content-Type": row.mime_type,
          "Content-Length": String(row.size_bytes),
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
          "Cross-Origin-Resource-Policy": "same-site",
        },
      });
    });
  } catch (error) {
    console.error("SOCIALITY_PROFILE_MEDIA_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703"
      ? "Le stockage des médias de profil doit être initialisé avec la migration consolidée V35."
      : "Média momentanément indisponible." }, 503);
  }
}
