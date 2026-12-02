import { db, currentUser } from "../../../../../lib/server/sociality.js";
import { readMediaRow, deleteMediaObject, mediaResponse, mediaSignatureMatches } from "../../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safeHeaders = { "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "Cache-Control": "private, no-store", "Content-Disposition": "inline" };

export async function GET(request, context) {
  const { mediaId: rawId } = await context.params;
  const mediaId = String(rawId || "");
  if (!UUID.test(mediaId)) return new Response("Not found", { status: 404, headers: safeHeaders });
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return new Response("Unauthorized", { status: 401, headers: safeHeaders });
      const result = await client.query(
        `SELECT mime_type,media_data,size_bytes,storage_provider,storage_key,etag
           FROM sociality_user_media WHERE id=$1 AND owner_id=$2 LIMIT 1`, [mediaId, String(user.id)],
      );
      const row = result.rows[0];
      if (!row) return new Response("Not found", { status: 404, headers: safeHeaders });
      if (!["image/jpeg", "image/png", "image/webp"].includes(row.mime_type)) return new Response("Invalid media", { status: 415, headers: safeHeaders });
      const bytes = await readMediaRow(row, "media_data");
      if (!bytes || bytes.length < 16 || !mediaSignatureMatches(bytes, row.mime_type)) return new Response("Media missing, corrupted or invalid", { status: 404, headers: safeHeaders });
      return mediaResponse(bytes, row.mime_type, { cache: "private, no-store", etag: row.etag });
    });
  } catch (error) {
    console.error("SOCIALITY_WALLPAPER_READ_FAILED", { code: error?.code || "UNKNOWN" });
    return new Response(error?.code === "MEDIA_STORAGE_NOT_CONFIGURED" ? "Object storage not configured" : "Temporarily unavailable", { status: 503, headers: safeHeaders });
  }
}

export async function DELETE(request, context) {
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).origin !== new URL(request.url).origin) return Response.json({ ok: false, error: "Origine de requête non autorisée." }, { status: 403, headers: safeHeaders }); }
    catch { return Response.json({ ok: false, error: "Origine de requête invalide." }, { status: 403, headers: safeHeaders }); }
  }
  const { mediaId: rawId } = await context.params;
  const mediaId = String(rawId || "");
  if (!UUID.test(mediaId)) return Response.json({ ok: false, error: "Fond introuvable." }, { status: 404, headers: safeHeaders });
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return Response.json({ ok: false, error: "Connexion requise." }, { status: 401, headers: safeHeaders });
      await client.query("BEGIN");
      let storageKey = null;
      try {
        const owned = await client.query(`SELECT storage_provider,storage_key FROM sociality_user_media WHERE id=$1 AND owner_id=$2 FOR UPDATE`, [mediaId, String(user.id)]);
        if (!owned.rows[0]) { await client.query("ROLLBACK"); return Response.json({ ok: false, error: "Fond introuvable ou accès refusé." }, { status: 404, headers: safeHeaders }); }
        if (owned.rows[0].storage_provider === "r2") storageKey = owned.rows[0].storage_key || null;
        const prefsResult = await client.query(`SELECT appearance_preferences FROM sociality_users WHERE id=$1 FOR UPDATE`, [user.id]);
        const next = { ...(prefsResult.rows[0]?.appearance_preferences || {}) };
        if (next.wallpaperServerMediaId === mediaId) { next.wallpaperServerMediaId = ""; next.wallpaperStyle = "neutral"; next.wallpaperMediaType = ""; }
        if (Array.isArray(next.savedThemes)) next.savedThemes = next.savedThemes.map((theme) => theme?.wallpaperServerMediaId === mediaId ? { ...theme, wallpaperServerMediaId: "", wallpaperStyle: "crown" } : theme);
        const updated = await client.query(
          `UPDATE sociality_users SET appearance_preferences=$1::jsonb, appearance_revision=appearance_revision+1,
             appearance_updated_at=NOW(), updated_at=NOW() WHERE id=$2 RETURNING appearance_revision`,
          [JSON.stringify(next), user.id],
        );
        await client.query("DELETE FROM sociality_user_media WHERE id=$1 AND owner_id=$2", [mediaId, String(user.id)]);
        await client.query("COMMIT");
        if (storageKey) await deleteMediaObject(storageKey).catch((error) => console.error("SOCIALITY_WALLPAPER_OBJECT_DELETE_FAILED", { code: error?.code || "UNKNOWN" }));
        return Response.json({ ok: true, revision: Number(updated.rows[0]?.appearance_revision || 1) }, { status: 200, headers: safeHeaders });
      } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    });
  } catch (error) {
    console.error("SOCIALITY_WALLPAPER_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return Response.json({ ok: false, error: "Suppression du fond impossible pour le moment." }, { status: 503, headers: safeHeaders });
  }
}
