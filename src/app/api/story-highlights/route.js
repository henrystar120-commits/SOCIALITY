import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { getProfilePrivacyContext, redactProfilePerson } from "../../../lib/server/profile-privacy.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

function mapHighlight(row, viewerId, ownerId) {
  const archived = row.is_archived === true;
  const own = String(viewerId || "") === String(ownerId || "");
  const mediaSuffix = archived ? (own ? "?archive=1" : "?highlight=1") : "";
  return {
    id: String(row.highlight_id), title: row.title,
    createdAt: row.highlight_created_at,
    story: {
      id: String(row.story_id), author_id: String(row.author_id), content: row.content,
      created_at: row.created_at, expires_at: row.expires_at, media_id: row.media_id,
      media_type: row.media_type, audio_id: row.audio_id, audio_url: row.audio_id ? `/api/stories/audio/${encodeURIComponent(row.audio_id)}${mediaSuffix}` : "", audience: row.audience, appearance: row.appearance,
      interactive: row.interactive, username: row.username, display_name: row.display_name,
      avatar_url: row.avatar_url, is_archived: archived,
      media_url: row.media_id ? `/api/stories/media/${encodeURIComponent(row.media_id)}${mediaSuffix}` : "",
    },
  };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      const username = String(new URL(request.url).searchParams.get("username") || "").trim().replace(/^@/, "").toLowerCase();
      let ownerId = viewerId;
      if (username) {
        const target = await client.query("SELECT id,is_private FROM sociality_users WHERE LOWER(username)=$1 AND status='active' LIMIT 1", [username]);
        if (!target.rows.length) return json({ ok: false, error: "Profil introuvable." }, 404);
        ownerId = String(target.rows[0].id);
        if (target.rows[0].is_private === true && ownerId !== viewerId) {
          const accepted = await client.query("SELECT 1 FROM sociality_follows WHERE follower_id::text=$1 AND following_id::text=$2 LIMIT 1", [viewerId, ownerId]);
          if (!accepted.rows.length) return json({ ok: true, highlights: [], privateAccessRequired: true });
        }
      }
      if (!ownerId) return json({ ok: false, error: "Connexion requise." }, 401);
      const ownerPrivacy = await getProfilePrivacyContext(client, viewerId, ownerId);
      if (!ownerPrivacy.canView("posts")) return json({ ok: true, highlights: [] });
      const result = await client.query(
        `SELECT h.id AS highlight_id,h.title,h.created_at AS highlight_created_at,
                s.id AS story_id,s.author_id,s.content,s.created_at,s.expires_at,s.media_id,s.media_type,s.audio_id,s.audience,s.appearance,s.interactive,
                u.username,u.display_name,u.avatar_url,
                (s.expires_at<=NOW()) AS is_archived
           FROM sociality_story_highlights h
           JOIN sociality_stories s ON s.id::text=h.story_id
           JOIN sociality_users u ON u.id=s.author_id
          WHERE h.owner_id=$1 AND u.status='active'
            AND (
              s.author_id::text=$2
              OR s.audience='public'
              OR (s.audience='followers' AND $2<>'' AND EXISTS (
                SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2 AND f.following_id::text=s.author_id::text
              ))
              OR (s.audience='close_friends' AND $2<>'' AND EXISTS (
                SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text=s.author_id::text AND cf.friend_id::text=$2
              ))
            )
          ORDER BY h.created_at DESC LIMIT 80`, [ownerId, viewerId]);
      const authorPrivacy = await getProfilePrivacyContext(client, viewerId, ownerId);
      const highlights = result.rows.map((row) => {
        const item = mapHighlight(row, viewerId, ownerId);
        const safe = redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, authorPrivacy);
        return { ...item, story: { ...item.story, username: safe.username, display_name: safe.display_name, avatar_url: safe.avatar_url } };
      });
      return json({ ok: true, highlights });
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_HIGHLIGHTS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703" ? "Exécute la migration consolidée V35 dans Neon." : "Stories à la une indisponibles." }, 503);
  }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let storyId = "", title = "";
  try { const body = await request.json(); storyId = String(body?.storyId || "").trim(); title = String(body?.title || "Souvenir").trim().slice(0, 48); }
  catch { return json({ ok: false, error: "Données invalides." }, 400); }
  if (!storyId || storyId.length > 128 || !title) return json({ ok: false, error: "Story ou titre invalide." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const storyResult = await client.query(
        `SELECT s.id FROM sociality_stories s
          WHERE s.id::text=$1 AND s.author_id::text=$2 AND s.created_at>NOW()-INTERVAL '365 days' LIMIT 1`,
        [storyId, String(user.id)],
      );
      if (!storyResult.rows.length) return json({ ok: false, error: "Seules tes propres stories récentes peuvent être ajoutées à la une." }, 403);
      const result = await client.query(
        `INSERT INTO sociality_story_highlights (id,owner_id,story_id,title)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (owner_id,story_id) DO UPDATE SET title=EXCLUDED.title,updated_at=NOW()
         RETURNING id,title,story_id,created_at`,
        [randomUUID(), String(user.id), storyId, title],
      );
      return json({ ok: true, highlight: result.rows[0] }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_STORY_HIGHLIGHTS_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703" ? "Exécute la migration consolidée V35 dans Neon." : "Ajout à la une impossible." }, 503);
  }
}
