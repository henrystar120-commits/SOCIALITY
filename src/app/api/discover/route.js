import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { inspectSocialitySchema, schemaUnavailable } from "../../../lib/server/sociality-core-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;
const DISCOVER_SCHEMA = {
  relations: ["sociality_users", "sociality_posts", "sociality_post_media", "sociality_reactions", "sociality_comments", "sociality_follows", "sociality_profile_field_privacy", "sociality_close_friends", "sociality_discover_hidden_posts", "sociality_user_identity_badges"],
  columns: {
    sociality_users: ["id", "username", "display_name", "avatar_url", "bio", "role", "account_type", "subscription_tier", "verification_status", "status", "is_private"],
    sociality_posts: ["id", "author_id", "content", "post_type", "visibility", "status", "created_at", "deleted_at"],
    sociality_post_media: ["id", "post_id", "media_type", "mime_type", "file_name", "size_bytes", "position", "storage_key", "created_at"],
    sociality_reactions: ["post_id", "user_id", "created_at"],
    sociality_comments: ["id", "post_id", "author_id", "content", "created_at"],
    sociality_follows: ["follower_id", "following_id"],
    sociality_profile_field_privacy: ["user_id", "field_key", "visibility"],
    sociality_close_friends: ["owner_id", "friend_id"],
    sociality_discover_hidden_posts: ["user_id", "post_id", "created_at"],
    sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"],
  },
};

function decodeCursor(value) {
  if (!value) return null;
  if (value.length > 600) throw new Error("CURSOR_INVALID");
  let parsed;
  try { parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")); }
  catch { throw new Error("CURSOR_INVALID"); }
  if (!parsed || !Number.isFinite(Number(parsed.rank)) || !parsed.createdAt || !parsed.id || String(parsed.id).length > 128 || Number.isNaN(new Date(parsed.createdAt).getTime())) {
    throw new Error("CURSOR_INVALID");
  }
  return { rank: Number(parsed.rank), createdAt: new Date(parsed.createdAt).toISOString(), id: String(parsed.id) };
}

function encodeCursor(row, mode) {
  const rank = mode === "popular" ? Number(row.discover_score || 0) : mode === "recommended" ? Number(row.discover_followed_rank || 0) : 0;
  return Buffer.from(JSON.stringify({ rank, createdAt: new Date(row.created_at).toISOString(), id: String(row.id) })).toString("base64url");
}

export async function GET(request) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("q") || "").trim().slice(0, 80);
  const requestedMode = String(url.searchParams.get("mode") || "recommended");
  const mode = ["recommended", "popular", "recent"].includes(requestedMode) ? requestedMode : "recommended";
  let cursor;
  try { cursor = decodeCursor(String(url.searchParams.get("cursor") || "")); }
  catch { return json({ ok: false, error: "Curseur de découverte invalide. Actualise les résultats." }, 400); }
  const pattern = query ? `%${query.replace(/[\\%_]/g, "\\$&")}%` : null;

  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, DISCOVER_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "Discover");
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      const postsResult = await client.query(
        `WITH candidates AS (
          SELECT p.id, p.author_id, p.content, p.post_type, p.visibility, p.created_at,
                 u.username, u.display_name, u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
                 COALESCE((SELECT json_agg(json_build_object(
                   'id',m.id,'url','/api/posts/media/' || m.id::text,'type',m.media_type,
                   'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes
                 ) ORDER BY m.position,m.created_at) FROM sociality_post_media m WHERE m.post_id::text=p.id::text), '[]'::json) AS media_items,
                 COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                   FROM sociality_user_identity_badges b WHERE b.user_id::text=u.id::text
                     AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                 (SELECT COUNT(*)::int FROM sociality_reactions r WHERE r.post_id=p.id) AS reactions_count,
                 (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id=p.id) AS comments_count,
                 CASE WHEN $1<>'' AND EXISTS (
                   SELECT 1 FROM sociality_reactions mine WHERE mine.post_id=p.id AND mine.user_id::text=$1
                 ) THEN TRUE ELSE FALSE END AS liked_by_me,
                 CASE WHEN $1<>'' THEN (
                   SELECT mine.reaction FROM sociality_reactions mine WHERE mine.post_id=p.id AND mine.user_id::text=$1 LIMIT 1
                 ) ELSE NULL END AS my_reaction,
                 (SELECT COUNT(*)::int FROM sociality_reactions r WHERE r.post_id=p.id) * 2
                   + (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id=p.id) AS discover_score,
                 CASE WHEN $1<>'' AND EXISTS (
                   SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$1 AND f.following_id::text=p.author_id::text
                 ) THEN 1 ELSE 0 END AS discover_followed_rank
            FROM sociality_posts p JOIN sociality_users u ON u.id::text=p.author_id::text
           WHERE p.status='published' AND p.deleted_at IS NULL AND p.visibility='public' AND u.status='active'
             AND COALESCE(u.is_private,FALSE)=FALSE
             AND ($2::text IS NULL OR p.content ILIKE $2 OR u.username ILIKE $2 OR u.display_name ILIKE $2)
             AND ($1='' OR NOT EXISTS (
               SELECT 1 FROM sociality_discover_hidden_posts h WHERE h.user_id::text=$1::text AND h.post_id::text=p.id::text
             ))
        )
        SELECT * FROM candidates
         WHERE ($4::int IS NULL OR
           (CASE WHEN $3='popular' THEN discover_score WHEN $3='recommended' THEN discover_followed_rank ELSE 0 END) < $4
           OR ((CASE WHEN $3='popular' THEN discover_score WHEN $3='recommended' THEN discover_followed_rank ELSE 0 END) = $4
             AND (created_at < $5::timestamptz OR (created_at = $5::timestamptz AND id::text < $6::text))))
         ORDER BY
           CASE WHEN $3='popular' THEN discover_score ELSE 0 END DESC,
           CASE WHEN $3='recommended' THEN discover_followed_rank ELSE 0 END DESC,
           created_at DESC, id::text DESC
         LIMIT $7`,
        [viewerId, pattern, mode, cursor?.rank ?? null, cursor?.createdAt ?? null, cursor?.id ?? null, PAGE_SIZE + 1],
      );

      const hasMore = postsResult.rows.length > PAGE_SIZE;
      const pageRows = postsResult.rows.slice(0, PAGE_SIZE);
      const nextCursor = hasMore && pageRows.length ? encodeCursor(pageRows[pageRows.length - 1], mode) : null;

      const creatorsResult = await client.query(
        `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio,
                u.role,u.account_type,u.subscription_tier,u.verification_status,u.is_private,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM sociality_user_identity_badges b WHERE b.user_id::text=u.id::text AND b.badge_key IS NOT NULL
                    AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                COUNT(f.follower_id)::int AS followers_count,
                CASE WHEN $1<>'' THEN EXISTS (SELECT 1 FROM sociality_follows mine WHERE mine.follower_id::text=$1 AND mine.following_id::text=u.id::text) ELSE FALSE END AS is_following
           FROM sociality_users u
           LEFT JOIN sociality_follows f ON f.following_id::text=u.id::text
          WHERE u.status='active' AND ($1='' OR u.id::text<>$1)
            AND ($2::text IS NULL OR u.username ILIKE $2 OR u.display_name ILIKE $2)
          GROUP BY u.id, u.username, u.display_name, u.avatar_url, u.bio, u.role, u.created_at
          ORDER BY followers_count DESC, u.created_at DESC LIMIT 12`, [viewerId, pattern]);

      const contentRows = await client.query(
        `SELECT p.content FROM sociality_posts p JOIN sociality_users u ON u.id::text=p.author_id::text
          WHERE p.status='published' AND p.deleted_at IS NULL AND p.visibility='public' AND u.status='active'
            AND COALESCE(u.is_private,FALSE)=FALSE
            AND p.created_at > NOW() - INTERVAL '30 days'
            AND ($1::text IS NULL OR p.content ILIKE $1 OR u.username ILIKE $1 OR u.display_name ILIKE $1)
            AND ($2='' OR NOT EXISTS (SELECT 1 FROM sociality_discover_hidden_posts h WHERE h.user_id::text=$2::text AND h.post_id::text=p.id::text))
          ORDER BY p.created_at DESC LIMIT 500`, [pattern, viewerId]);
      const tagCounts = new Map();
      for (const row of contentRows.rows) {
        for (const match of String(row.content || "").matchAll(/#([\p{L}\p{N}_]{2,32})/gu)) {
          const tag = match[1].toLocaleLowerCase("fr-FR");
          tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
        }
      }
      const normalizedQuery = query.replace(/^#/, "").toLocaleLowerCase("fr-FR");
      const topics = [...tagCounts.entries()]
        .filter(([tag]) => !query || tag.includes(normalizedQuery))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 16)
        .map(([tag, postsCount]) => ({ tag, postsCount }));

      const privacyById = await getProfilePrivacyContexts(client, viewerId, [
        ...pageRows.map((row) => row.author_id), ...creatorsResult.rows.map((row) => row.id),
      ]);
      const safePosts = pageRows.flatMap((row) => {
        const privacy = privacyById.get(String(row.author_id));
        if (privacy && !privacy.canView("posts")) return [];
        if (!privacy) return [row];
        return [{ ...row, ...redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, privacy),
          account_type: privacy.canView("account_type") ? row.account_type : "personal" }];
      });
      const safeCreators = creatorsResult.rows.flatMap((row) => {
        const privacy = privacyById.get(String(row.id));
        if (!privacy || !privacy.canView("username")) return [];
        const safe = redactProfilePerson(row, privacy);
        return [{ ...safe, account_type: privacy.canView("account_type") ? row.account_type : "personal" }];
      });
      return json({ ok: true, query, mode, posts: safePosts, creators: safeCreators,
        topics, nextCursor, hasMore, pageSize: PAGE_SIZE, generatedAt: new Date().toISOString() });
    });
  } catch (error) {
    console.error("SOCIALITY_DISCOVER_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703"
      ? "Le schéma de Discover est incomplet. Exécute la migration consolidée V35 dans Neon, puis vérifie les tables de base Posts/Réactions/Commentaires/Abonnements."
      : "Discover est momentanément indisponible." }, 503);
  }
}
