import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
const ALLOWED_MEDIA = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"]);
const AUDIENCES = new Set(["public", "followers", "close_friends"]);

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

function hasValidSignature(type, bytes) {
  if (type === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => bytes[i] === v);
  if (type === "image/webp") return bytes.length >= 12 && Buffer.from(bytes.slice(0,4)).toString("ascii") === "RIFF" && Buffer.from(bytes.slice(8,12)).toString("ascii") === "WEBP";
  if (type === "video/mp4") return bytes.length >= 12 && Buffer.from(bytes.slice(4,8)).toString("ascii") === "ftyp";
  if (type === "video/webm") return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  return false;
}

function cleanAppearance(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const hex = (raw, fallback) => /^#[0-9a-f]{6}$/i.test(String(raw || "")) ? String(raw).toLowerCase() : fallback;
  return {
    background: typeof source.background === "string" && source.background.length <= 180 && /^(?:linear|radial)-gradient\(/i.test(source.background) && !/(?:url|image-set|expression|var)\s*\(/i.test(source.background) && /^[a-z0-9#(),.%\s-]+$/i.test(source.background) ? source.background : "linear-gradient(135deg,#111827,#312e46,#111827)",
    textColor: hex(source.textColor, "#ffffff"),
    font: ["bold", "light", "serif", "mono"].includes(source.font) ? source.font : "bold",
    position: ["top", "center", "bottom"].includes(source.position) ? source.position : "center",
    align: ["left", "center", "right"].includes(source.align) ? source.align : "center",
  };
}

export async function GET(request) {
  const archiveMode = new URL(request.url).searchParams.get("archive") === "1";
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      if (archiveMode && !user) return json({ ok: false, error: "Connexion requise pour consulter ton archive." }, 401);
      const result = archiveMode ? await client.query(
        `SELECT s.id, s.author_id, s.content, s.created_at, s.expires_at,
                s.media_id, s.media_type, s.audience, s.appearance,
                u.username, u.display_name, u.avatar_url,
                (SELECT COUNT(*)::int FROM sociality_story_views v WHERE v.story_id = s.id::text) AS views_count,
                TRUE AS seen_by_me
           FROM sociality_stories s JOIN sociality_users u ON u.id=s.author_id
          WHERE s.author_id::text=$1 AND u.status='active' AND s.expires_at<=NOW() AND s.created_at>NOW()-INTERVAL '30 days'
          ORDER BY s.created_at DESC LIMIT 100`, [viewerId]) : await client.query(
        `SELECT s.id, s.author_id, s.content, s.created_at, s.expires_at,
                s.media_id, s.media_type, s.audience, s.appearance,
                u.username, u.display_name, u.avatar_url,
                CASE WHEN s.author_id::text = $1 THEN
                  (SELECT COUNT(*)::int FROM sociality_story_views v WHERE v.story_id = s.id::text)
                ELSE 0 END AS views_count,
                EXISTS (SELECT 1 FROM sociality_story_views v WHERE v.story_id = s.id::text AND v.viewer_id = $1) AS seen_by_me
           FROM sociality_stories s
           JOIN sociality_users u ON u.id = s.author_id
          WHERE s.expires_at > NOW() AND u.status = 'active'
            AND (
              s.audience = 'public'
              OR s.author_id::text = $1
              OR (s.audience = 'followers' AND $1 <> '' AND EXISTS (
                SELECT 1 FROM sociality_follows f WHERE f.follower_id::text = $1 AND f.following_id::text = s.author_id::text
              ))
              OR (s.audience = 'close_friends' AND $1 <> '' AND EXISTS (
                SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text = s.author_id::text AND cf.friend_id::text = $1
              ))
            )
          ORDER BY s.created_at DESC LIMIT 100`, [viewerId]);
      return json({ ok: true, stories: result.rows.map((row) => ({
        ...row,
        is_archived: archiveMode,
        media_url: row.media_id ? `/api/stories/media/${encodeURIComponent(row.media_id)}${archiveMode ? "?archive=1" : ""}` : "",
      })) });
    });
  } catch (error) {
    console.error("SOCIALITY_STORIES_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703" || error?.code === "42P01"
      ? "La migration SOCIALITY Phase 3 doit être appliquée dans Neon."
      : "Stories indisponibles." }, 503);
  }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_MEDIA_BYTES + 96 * 1024) return json({ ok: false, error: "Média trop volumineux. Limite : 4 Mo." }, 413);

  let content = "", audience = "followers", appearance = cleanAppearance({}), file = null;
  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      content = String(form.get("content") || "").trim();
      audience = String(form.get("audience") || "followers");
      const rawAppearance = form.get("appearance");
      if (typeof rawAppearance === "string") {
        try { appearance = cleanAppearance(JSON.parse(rawAppearance)); } catch { return json({ ok: false, error: "Réglages de story invalides." }, 400); }
      }
      const candidate = form.get("media");
      if (candidate && typeof candidate.arrayBuffer === "function" && candidate.size > 0) file = candidate;
    } else {
      const body = await request.json();
      content = String(body.content || "").trim();
      audience = String(body.audience || "followers");
      appearance = cleanAppearance(body.appearance);
    }
  } catch {
    return json({ ok: false, error: "Données de story invalides." }, 400);
  }
  if (!AUDIENCES.has(audience)) return json({ ok: false, error: "Audience de story invalide." }, 400);
  if (!content && !file) return json({ ok: false, error: "Ajoute un texte ou un média avant de publier." }, 400);
  if (content.length > 500) return json({ ok: false, error: "Le texte de la story est trop long (500 caractères maximum)." }, 400);

  let bytes = null;
  if (file) {
    if (!ALLOWED_MEDIA.has(file.type)) return json({ ok: false, error: "Formats acceptés : JPG, PNG, WebP, MP4 et WebM." }, 415);
    if (file.size < 16 || file.size > MAX_MEDIA_BYTES) return json({ ok: false, error: "Le média de story doit faire 4 Mo maximum." }, 413);
    bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength !== file.size || !hasValidSignature(file.type, bytes)) return json({ ok: false, error: "Le fichier ne correspond pas à un média valide." }, 415);
  }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const storyId = randomUUID();
      const mediaId = file ? randomUUID() : null;
      await client.query("BEGIN");
      try {
        if (file) {
          await client.query(
            `INSERT INTO sociality_story_media (id, owner_id, mime_type, media_data, size_bytes)
             VALUES ($1, $2, $3, $4, $5)`,
            [mediaId, String(user.id), file.type, Buffer.from(bytes), bytes.byteLength],
          );
        }
        const inserted = await client.query(
          `INSERT INTO sociality_stories (id, author_id, content, media_id, media_type, audience, appearance)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
           RETURNING id, author_id, content, created_at, expires_at, media_id, media_type, audience, appearance`,
          [storyId, user.id, content, mediaId, file ? (file.type.startsWith("video/") ? "video" : "image") : "text", audience, JSON.stringify(appearance)],
        );
        await client.query("COMMIT");
        const row = inserted.rows[0];
        return json({ ok: true, story: {
          ...row,
          username: user.username,
          display_name: user.display_name,
          avatar_url: user.avatar_url,
          views_count: 0,
          seen_by_me: false,
          media_url: mediaId ? `/api/stories/media/${encodeURIComponent(mediaId)}` : "",
        } }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    console.error("SOCIALITY_STORIES_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703" || error?.code === "42P01"
      ? "La migration SOCIALITY Phase 3 doit être appliquée dans Neon."
      : "Publication de la story impossible." }, 503);
  }
}
