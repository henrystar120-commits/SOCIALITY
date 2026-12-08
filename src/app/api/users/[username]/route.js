import { db, json, currentUser, loadIdentityBadgesForUser } from "../../../../lib/server/sociality.js";
import { getProfilePrivacyContext, getProfilePrivacyContexts, redactProfileRow, redactProfilePerson } from "../../../../lib/server/profile-privacy.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isObject(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}
function cleanCustomization(value) {
  const source = isObject(value) ? value : {};
  const crop = (input) => ({
    x: clamp(input?.x, 0, 100, 50),
    y: clamp(input?.y, 0, 100, 50),
    scale: clamp(input?.scale, 100, 160, 100),
  });
  return {
    layout: ["classic", "spotlight", "minimal"].includes(source.layout) ? source.layout : "classic",
    surface: ["soft", "glass", "graphite"].includes(source.surface) ? source.surface : "soft",
    accent: typeof source.accent === "string" && /^#[0-9a-f]{6}$/i.test(source.accent) ? source.accent.toLowerCase() : "#8f8f8f",
    showBio: source.showBio !== false,
    showStats: source.showStats !== false,
    avatarCrop: crop(source.avatarCrop),
    bannerCrop: crop(source.bannerCrop),
  };
}
function cleanPublicLinks(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 5).flatMap((entry) => {
    if (!isObject(entry)) return [];
    try {
      const url = new URL(String(entry.url || ""));
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return [];
      const label = String(entry.label || "Lien").replace(/[<>]/g, "").trim().slice(0, 28) || url.hostname;
      return [{ label, url: url.toString() }];
    } catch { return []; }
  });
}
function cleanPublicSections(value) {
  const allowed = new Set(["posts", "highlights", "about", "collections"]);
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.slice(0, 4).flatMap((entry, index) => {
    if (!isObject(entry) || !allowed.has(entry.key) || seen.has(entry.key)) return [];
    seen.add(entry.key);
    return [{ key: entry.key, visible: entry.visible !== false, order: index }];
  });
}
function mapPerson(row) {
  const bannerId = String(row.profile_banner_media_id || "");
  return {
    id: String(row.id),
    username: row.username,
    name: row.display_name || row.username,
    displayName: row.display_name || row.username,
    handle: `@${row.username}`,
    avatar: row.avatar_url || "",
    avatarUrl: row.avatar_url || "",
    bannerUrl: bannerId ? `/api/profile/media/${encodeURIComponent(bannerId)}` : "",
    bio: row.bio || "",
    profileCustomization: cleanCustomization(row.profile_customization),
    profileLinks: cleanPublicLinks(row.profile_links),
    profileSections: cleanPublicSections(row.profile_sections),
    role: row.role || "user",
    isPrivate: row.is_private === true,
    accountType: row.account_type || "personal",
    subscriptionTier: row.subscription_tier || "free",
    verificationStatus: row.verification_status || "none",
    identityBadges: Array.isArray(row.identity_badges) ? row.identity_badges : [],
    serverBacked: true,
  };
}

export async function GET(request, context) {
  let stage = "route-parameters";
  const { username: rawUsername } = await context.params;
  const username = String(rawUsername || "").trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) {
    return json({ ok: false, error: "Pseudo invalide." }, 400);
  }

  try {
    return await db(async (client) => {
      stage = "session-resolution";
      const viewer = await currentUser(request, client).catch((error) => {
        console.warn("SOCIALITY_PUBLIC_PROFILE_VIEWER_SESSION_UNAVAILABLE", {
          code: typeof error?.code === "string" ? error.code : "UNKNOWN",
        });
        return null;
      });
      stage = "account-query";
      const accountResult = await client.query(
        `SELECT u.id,
                COALESCE(to_jsonb(u)->>'username','') AS username,
                COALESCE(to_jsonb(u)->>'display_name',to_jsonb(u)->>'username','') AS display_name,
                COALESCE(to_jsonb(u)->>'avatar_url','') AS avatar_url,
                COALESCE(to_jsonb(u)->>'bio','') AS bio,
                COALESCE(to_jsonb(u)->'profile_customization','{}'::jsonb) AS profile_customization,
                NULLIF(to_jsonb(u)->>'profile_banner_media_id','') AS profile_banner_media_id,
                COALESCE(to_jsonb(u)->'profile_links','[]'::jsonb) AS profile_links,
                COALESCE(to_jsonb(u)->'profile_sections','[{"key":"posts","visible":true}]'::jsonb) AS profile_sections,
                COALESCE(to_jsonb(u)->>'role','user') AS role,
                COALESCE(to_jsonb(u)->>'account_type','personal') AS account_type,
                COALESCE(to_jsonb(u)->>'subscription_tier','free') AS subscription_tier,
                COALESCE(to_jsonb(u)->>'verification_status','none') AS verification_status,
                COALESCE((to_jsonb(u)->>'is_private')::boolean,FALSE) AS is_private,
                (SELECT COUNT(*)::int FROM sociality_posts p
                  WHERE p.author_id::text=u.id::text
                    AND COALESCE(to_jsonb(p)->>'status','')='published'
                    AND to_jsonb(p)->>'deleted_at' IS NULL
                    AND COALESCE(to_jsonb(p)->>'visibility','public')='public') AS posts_count,
                (SELECT COUNT(DISTINCT f.follower_id)::int FROM sociality_follows f WHERE f.following_id::text=u.id::text) AS followers_count,
                (SELECT COUNT(DISTINCT f.following_id)::int FROM sociality_follows f WHERE f.follower_id::text=u.id::text) AS following_count,
                CASE WHEN $2 IS NULL THEN FALSE ELSE EXISTS (
                  SELECT 1 FROM sociality_follows f WHERE f.follower_id::text=$2::text AND f.following_id::text=u.id::text
                ) END AS following_by_me
           FROM public.sociality_users u
          WHERE LOWER(COALESCE(to_jsonb(u)->>'username',''))=$1
            AND COALESCE(to_jsonb(u)->>'status','active')='active'
          LIMIT 1`,
        [username, viewer?.id || null],
      );
      const row = accountResult.rows[0];
      if (!row) return json({ ok: false, error: "Compte introuvable." }, 404);
      row.identity_badges = await loadIdentityBadgesForUser(client, row.id).catch(() => []);
      stage = "profile-privacy";
      const privacy = await getProfilePrivacyContext(client, viewer?.id || null, row.id);
      const privateFollowAccess = row.is_private !== true || String(viewer?.id || "") === String(row.id) || row.following_by_me === true;
      const privateAccessRequired = row.is_private === true && !privateFollowAccess;
      const visibleProfileRow = redactProfileRow(row, privacy);

      stage = "profile-content-and-relations";
      const [postsResult, followersResult, followingResult] = await Promise.all([
        client.query(
          `SELECT p.id, p.author_id, p.content,
                  COALESCE(to_jsonb(p)->>'post_type','text') AS post_type,
                  COALESCE(to_jsonb(p)->>'visibility','public') AS visibility,
                  p.created_at,
                  COALESCE(to_jsonb(p)->>'category','Tout') AS category,
                  COALESCE(to_jsonb(p)->'hashtags','[]'::jsonb) AS hashtags,
                  COALESCE(to_jsonb(p)->'mentions','[]'::jsonb) AS mentions,
                  to_jsonb(p)->>'location' AS location,
                  u.username, u.display_name, u.avatar_url,u.role,
                  (SELECT COUNT(DISTINCT r.user_id)::int FROM sociality_reactions r WHERE r.post_id = p.id) AS reactions_count,
                  (SELECT COUNT(*)::int FROM sociality_comments c WHERE c.post_id = p.id) AS comments_count,
                  (SELECT r.reaction FROM sociality_reactions r
                    WHERE r.post_id::text = p.id::text AND r.user_id::text = $2::text
                    ORDER BY r.created_at DESC NULLS LAST LIMIT 1) AS my_reaction,
                  COALESCE((SELECT json_agg(json_build_object('id',m.id,'url','/api/posts/media/' || m.id,
                    'type',m.media_type,'mime_type',m.mime_type,'name',m.file_name,'size_bytes',m.size_bytes)
                    ORDER BY m.position,m.created_at) FROM sociality_post_media m WHERE m.post_id=p.id::text),'[]'::json) AS media_items
             FROM sociality_posts p
             JOIN sociality_users u ON u.id::text = p.author_id::text
            WHERE p.author_id::text = $1::text
              AND COALESCE(to_jsonb(p)->>'status','') = 'published'
              AND to_jsonb(p)->>'deleted_at' IS NULL
              AND (COALESCE(to_jsonb(p)->>'visibility','public') = 'public'
                OR p.author_id::text = COALESCE($2::text, '')
                OR (to_jsonb(p)->>'visibility' = 'followers' AND $2 IS NOT NULL AND EXISTS (
                  SELECT 1 FROM sociality_follows f WHERE f.follower_id::text = $2::text AND f.following_id::text = p.author_id::text
                ))
                OR (to_jsonb(p)->>'visibility' = 'close_friends' AND $2 IS NOT NULL AND EXISTS (
                  SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text = p.author_id::text AND cf.friend_id::text = $2::text
                )))
            ORDER BY p.created_at DESC LIMIT 60`,
          [row.id, viewer?.id || null],
        ),
        privacy.canView("followers_list") && !privateAccessRequired ? client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f JOIN sociality_users u ON u.id::text = f.follower_id::text
            WHERE f.following_id::text = $1::text AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [row.id],
        ) : Promise.resolve({ rows: [] }),
        privacy.canView("following_list") && !privateAccessRequired ? client.query(
          `SELECT DISTINCT ON (u.id) u.id, u.username, u.display_name, u.avatar_url, u.bio
             FROM sociality_follows f JOIN sociality_users u ON u.id::text = f.following_id::text
            WHERE f.follower_id::text = $1::text AND u.status = 'active'
            ORDER BY u.id, u.username ASC LIMIT 500`,
          [row.id],
        ) : Promise.resolve({ rows: [] }),
      ]);

      const relationIds = [
        ...followersResult.rows.map((person) => person.id),
        ...followingResult.rows.map((person) => person.id),
      ];
      stage = "relation-privacy";
      const relationPrivacy = await getProfilePrivacyContexts(client, viewer?.id || null, relationIds);
      const safePosts = postsResult.rows.map((post) => ({
        ...post,
        ...redactProfilePerson({ id: post.author_id, username: post.username, display_name: post.display_name, avatar_url: post.avatar_url }, privacy),
        location: privacy.canView("location") ? post.location : null,
        account_type: privacy.canView("account_type") ? (row.account_type || "personal") : "personal",
        subscription_tier: row.subscription_tier || "free",
        verification_status: row.verification_status || "none",
        identity_badges: Array.isArray(row.identity_badges) ? row.identity_badges : [],
        role: row.role || "user",
      }));
      const safeRelations = (items) => items.map((person) => {
        const personPrivacy = relationPrivacy.get(String(person.id));
        return personPrivacy ? redactProfilePerson(person, personPrivacy) : { ...person, username: `membre-${String(person.id).slice(-6)}`, display_name: `membre-${String(person.id).slice(-6)}`, avatar_url: "", bio: "" };
      });

      return json({
        ok: true,
        user: mapPerson(visibleProfileRow),
        privacy: { isOwner: privacy.isOwner, visibleFields: Object.entries(privacy.visibility).filter(([field]) => privacy.canView(field)).map(([field]) => field) },
        privateAccessRequired,
        stats: privacy.canView("stats") && !privateAccessRequired ? {
          posts: Number(row.posts_count || 0),
          followers: Number(row.followers_count || 0),
          following: Number(row.following_count || 0),
        } : { posts: null, followers: null, following: null },
        followingByMe: row.following_by_me === true,
        posts: privacy.canView("posts") && !privateAccessRequired ? safePosts : [],
        followers: safeRelations(followersResult.rows).map(mapPerson),
        following: safeRelations(followingResult.rows).map(mapPerson),
      });
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    console.error("SOCIALITY_PUBLIC_PROFILE_FAILED", {
      stage,
      code,
      relation: error?.table || null,
      column: error?.column || null,
      constraint: error?.constraint || null,
      message: String(error?.message || error).slice(0, 240),
    });
    return json({
      ok: false,
      error: "Profil momentanément indisponible.",
      code: "SOCIALITY_PUBLIC_PROFILE_READ_FAILED",
      diagnostic: { stage, code },
    }, 503);
  }
}
