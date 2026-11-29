import { db, currentUser } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safeHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cache-Control": "private, max-age=60",
  "Content-Disposition": "inline",
};

export async function GET(request, context) {
  const { mediaId: rawId } = await context.params;
  const mediaId = String(rawId || "");
  if (!UUID.test(mediaId)) return new Response("Not found", { status: 404, headers: safeHeaders });

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return new Response("Unauthorized", { status: 401, headers: safeHeaders });
      const result = await client.query(
        `SELECT mime_type, media_data FROM sociality_user_media
          WHERE id = $1 AND owner_id = $2 LIMIT 1`,
        [mediaId, String(user.id)],
      );
      const row = result.rows[0];
      if (!row) return new Response("Not found", { status: 404, headers: safeHeaders });
      const mime = ["image/jpeg", "image/png", "image/webp"].includes(row.mime_type) ? row.mime_type : "application/octet-stream";
      return new Response(Buffer.from(row.media_data), {
        status: 200,
        headers: { ...safeHeaders, "Content-Type": mime },
      });
    });
  } catch (error) {
    console.error("SOCIALITY_WALLPAPER_READ_FAILED", { code: error?.code || "UNKNOWN" });
    return new Response("Temporarily unavailable", { status: 503, headers: safeHeaders });
  }
}

export async function DELETE(request, context) {
  const { mediaId: rawId } = await context.params;
  const mediaId = String(rawId || "");
  if (!UUID.test(mediaId)) return Response.json({ ok: false, error: "Fond introuvable." }, { status: 404, headers: safeHeaders });

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return Response.json({ ok: false, error: "Connexion requise." }, { status: 401, headers: safeHeaders });
      await client.query("BEGIN");
      try {
        const owned = await client.query(
          `SELECT id FROM sociality_user_media WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
          [mediaId, String(user.id)],
        );
        if (!owned.rows[0]) {
          await client.query("ROLLBACK");
          return Response.json({ ok: false, error: "Fond introuvable ou accès refusé." }, { status: 404, headers: safeHeaders });
        }
        const prefsResult = await client.query(
          `SELECT appearance_preferences FROM sociality_users WHERE id = $1 FOR UPDATE`,
          [user.id],
        );
        const current = prefsResult.rows[0]?.appearance_preferences || {};
        const next = { ...current };
        if (next.wallpaperServerMediaId === mediaId) {
          next.wallpaperServerMediaId = "";
          next.wallpaperStyle = "crown";
          next.wallpaperMediaType = "";
        }
        if (Array.isArray(next.savedThemes)) {
          next.savedThemes = next.savedThemes.map((theme) => {
            if (!theme || theme.wallpaperServerMediaId !== mediaId) return theme;
            return { ...theme, wallpaperServerMediaId: "", wallpaperStyle: "crown" };
          });
        }
        const updated = await client.query(
          `UPDATE sociality_users
              SET appearance_preferences = $1::jsonb,
                  appearance_revision = appearance_revision + 1,
                  appearance_updated_at = NOW(),
                  updated_at = NOW()
            WHERE id = $2
            RETURNING appearance_revision`,
          [JSON.stringify(next), user.id],
        );
        await client.query(`DELETE FROM sociality_user_media WHERE id = $1 AND owner_id = $2`, [mediaId, String(user.id)]);
        await client.query("COMMIT");
        return Response.json({ ok: true, revision: Number(updated.rows[0]?.appearance_revision || 1) }, { status: 200, headers: safeHeaders });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_WALLPAPER_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return Response.json({ ok: false, error: "Suppression du fond impossible pour le moment." }, { status: 503, headers: safeHeaders });
  }
}
