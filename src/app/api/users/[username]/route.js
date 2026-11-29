import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function mapPerson(row) {
  return {
    id: String(row.id),
    username: row.username,
    name: row.display_name || row.username,
    displayName: row.display_name || row.username,
    handle: `@${row.username}`,
    avatar: row.avatar_url || "",
    avatarUrl: row.avatar_url || "",
    bio: row.bio || "",
    profileCustomization: row.profile_customization || { layout: "classic", surface: "soft", accent: "#8f8f8f", showBio: true, showStats: true },
    role: row.role || "user",
    serverBacked: true,
  };
}

export async function GET(request, context) {
  const { username: rawUsername } = await context.params;
  const username = String(rawUsername || "").trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) {
    return json({ ok: false, error: "Pseudo invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      const viewer = await currentUser(request, client).catch(() => null);
      let accountResult;
      try {
        accountResult = await client.query(
          `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio, u.profile_customization, u.role,
                  (SELECT COUNT(*)::int FROM sociality_posts p
                    WHERE p.author_id = u.id AND p.status = 'published' AND p.visibility = 'public') AS posts_count,
                  (SELECT COUNT(DISTINCT f.follower_id)::int FROM sociality_follows f WHERE f.following_id = u.id) AS followers_count,
                  (SELECT COUNT(DISTINCT f.following_id)::int FROM sociality_follows f WHERE f.follower_id = u.id) AS following_count,
                  CASE WHEN $2 IS NULL THEN FALSE ELSE EXISTS (
                    SELECT 1 FROM sociality_follows f WHERE f.follower_id = $2 AND f.following_id = u.id
                  ) END AS following_by_me
             FROM sociality_users u
            WHERE LOWER(u.username) = $1 AND u.status = 'active'
            LIMIT 1`,
          [username, viewer?.id || null],
        );
      } catch (error) {
        // Preserve public profile availability during a rolling deployment before V27 migration.
        if (error?.code !== "42703") throw error;
        accountResult = await client.query(
          `SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio, '{}'::jsonb AS profile_customization, u.role,
                  (SELECT COUNT(*)::int FROM sociality_posts p
                    WHERE p.author_id = u.id AND p.status = 'published' AND p.visibility = 'public') AS posts_count,
                  (SELECT COUNT(DISTINCT f.follower_id)::int FROM sociality_follows f WHERE f.following_id = u.id) AS followers_count,
                  (SELECT COUNT(DISTINCT f.following_id)::int FROM sociality_follows f WHERE f.follower_id = u.id) AS following_count,
                  CASE WHEN $2 IS NULL THEN FALSE ELSE EXISTS (
                    SELECT 1 FROM sociality_follows f WHERE f.follower_id = $2 AND f.following_id = u.id
                  ) END AS following_by_me
             FROM sociality_users u
            WHERE LOWER(u.username) = $1 AND u.status = 'active'
            LIMIT 1`,
          [username, viewer?.id || null],
        );
      }
      const row = accountResult.rows[0];
      if (!row) return json({ ok: false, error: "Compte introuvable." }, 404);

      const [postsResult, followersResult, followingResult] = await Promise.all([
        client.query(
          `SELECT p.id, p.author_id, p.content, p.post_type, p.visibility, p.created_at,
                  u.username, u.display_name, u.avatar_url,
                  (SELECT COUNT(DISTINCT r.user_id)::int FROM sociality_reactions r WHERE r.post_id = p.id) AS reactions_count,
                  (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id = p.id) AS comments_count,
                  (SELECT r.reaction FROM sociality_reactions r
                    WHERE r.post_id = p.id AND r.user_id = $2
                    ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction
             FROM sociality_posts p
             JOIN sociality_users u ON u.id = p.author_id
            WHERE p.author_id = $1 AND p.status = 'published' AND p.visibility = 'public'
            ORDER BY p.created_at DESC LIMIT 60`,
          [row.id, viewer?.id || null],
        ),
        client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f JOIN sociality_users u ON u.id = f.follower_id
            WHERE f.following_id = $1 AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [row.id],
        ),
        client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f JOIN sociality_users u ON u.id = f.following_id
            WHERE f.follower_id = $1 AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [row.id],
        ),
      ]);

      return json({
        ok: true,
        user: mapPerson(row),
        stats: {
          posts: Number(row.posts_count || 0),
          followers: Number(row.followers_count || 0),
          following: Number(row.following_count || 0),
        },
        followingByMe: row.following_by_me === true,
        posts: postsResult.rows,
        followers: followersResult.rows.map(mapPerson),
        following: followingResult.rows.map(mapPerson),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_PUBLIC_PROFILE_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    });
    return json({ ok: false, error: "Profil momentanément indisponible." }, 503);
  }
}
