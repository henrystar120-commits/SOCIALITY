import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { probeMediaBucket } from "../../../../lib/server/sociality-media.js";
import { getSocialityPublicationSchemaStatus } from "../../../../lib/server/sociality-publish-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const READ_ROLES = new Set(["admin", "semi_admin", "super_admin"]);
const TABLES = [
  "sociality_users",
  "sociality_posts",
  "sociality_post_media",
  "sociality_stories",
  "sociality_comments",
  "sociality_reactions",
  "sociality_follows",
  "sociality_messages",
  "sociality_sessions",
  "sociality_user_identity_badges",
  "sociality_identity_audit",
];

function normalizeRole(role) {
  const value = String(role || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (value === "superadmin") return "super_admin";
  if (value === "semiadmin") return "semi_admin";
  return value;
}

function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

async function inspectTables(client) {
  const result = await client.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [TABLES],
  );
  const map = new Map();
  for (const row of result.rows) {
    if (!map.has(row.table_name)) map.set(row.table_name, new Set());
    map.get(row.table_name).add(row.column_name);
  }
  return map;
}

async function countTable(client, table, columns, extraWhere = "") {
  if (!columns.has(table)) return null;
  const result = await client.query(`SELECT COUNT(*)::bigint AS total FROM public.${table} ${extraWhere}`);
  return asNumber(result.rows[0]?.total);
}

async function dailySeries(client, tables) {
  const sources = [
    ["users", "sociality_users"],
    ["posts", "sociality_posts"],
    ["comments", "sociality_comments"],
    ["reactions", "sociality_reactions"],
  ];
  const days = new Map();
  for (const [key, table] of sources) {
    if (!tables.get(table)?.has("created_at")) continue;
    const result = await client.query(
      `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day, COUNT(*)::int AS total
         FROM public.${table}
        WHERE created_at >= CURRENT_DATE - INTERVAL '13 days'
        GROUP BY created_at::date ORDER BY created_at::date`,
    );
    for (const row of result.rows) {
      if (!days.has(row.day)) days.set(row.day, { day: row.day, users: 0, posts: 0, comments: 0, reactions: 0 });
      days.get(row.day)[key] = asNumber(row.total);
    }
  }
  const result = await client.query(
    `SELECT to_char(day::date, 'YYYY-MM-DD') AS day
       FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day') AS series(day)
      ORDER BY day`,
  );
  return result.rows.map(({ day }) => days.get(day) || { day, users: 0, posts: 0, comments: 0, reactions: 0 });
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const actor = await currentUser(request, client);
      if (!actor) return json({ ok: false, error: "Connexion requise." }, 401);
      const role = normalizeRole(actor.role);
      if (!READ_ROLES.has(role)) return json({ ok: false, error: "Accès réservé à l'administration SOCIALITY." }, 403);

      const startedAt = Date.now();
      await client.query("SELECT 1");
      const databaseLatencyMs = Date.now() - startedAt;
      const tables = await inspectTables(client);
      const countNames = [
        ["users", "sociality_users"],
        ["posts", "sociality_posts"],
        ["media", "sociality_post_media"],
        ["stories", "sociality_stories"],
        ["comments", "sociality_comments"],
        ["reactions", "sociality_reactions"],
        ["follows", "sociality_follows"],
        ["messages", "sociality_messages"],
        ["sessions", "sociality_sessions"],
        ["identityBadges", "sociality_user_identity_badges"],
        ["identityAudit", "sociality_identity_audit"],
      ];
      const counts = {};
      for (const [key, table] of countNames) counts[key] = await countTable(client, table, tables);

      const usersColumns = tables.get("sociality_users") || new Set();
      const postsColumns = tables.get("sociality_posts") || new Set();
      const mediaColumns = tables.get("sociality_post_media") || new Set();
      const usersActive = usersColumns.has("status")
        ? await countTable(client, "sociality_users", tables, "WHERE status = 'active'")
        : null;
      const usersNew7d = usersColumns.has("created_at")
        ? await countTable(client, "sociality_users", tables, "WHERE created_at >= NOW() - INTERVAL '7 days'")
        : null;
      const postsPublished = postsColumns.has("status")
        ? await countTable(client, "sociality_posts", tables, "WHERE status = 'published'")
        : counts.posts;
      const postsNew7d = postsColumns.has("created_at")
        ? await countTable(client, "sociality_posts", tables, "WHERE created_at >= NOW() - INTERVAL '7 days'")
        : null;
      let videoMedia = null;
      if (mediaColumns.has("media_type")) {
        const videoResult = await client.query(
          `SELECT COUNT(*)::bigint AS total FROM public.sociality_post_media WHERE LOWER(media_type) IN ('video','reel')`,
        );
        videoMedia = asNumber(videoResult.rows[0]?.total);
      }

      let recentUsers = [];
      if (["id", "username", "display_name", "avatar_url", "role", "status", "account_type", "subscription_tier", "created_at"].every((column) => usersColumns.has(column))) {
        const result = await client.query(
          `SELECT id, username, display_name, avatar_url, role, status, account_type, subscription_tier, created_at
             FROM public.sociality_users ORDER BY created_at DESC LIMIT 8`,
        );
        recentUsers = result.rows.map((row) => ({
          id: String(row.id), username: row.username, displayName: row.display_name || row.username,
          avatarUrl: row.avatar_url || "", role: row.role || "user", status: row.status || "unknown",
          accountType: row.account_type || "personal", subscriptionTier: row.subscription_tier || "free",
          createdAt: row.created_at,
        }));
      }

      let recentPosts = [];
      if (["id", "author_id", "content", "post_type", "visibility", "status", "created_at"].every((column) => postsColumns.has(column)) && ["username", "display_name"].every((column) => usersColumns.has(column))) {
        const mediaCountSql = mediaColumns.has("post_id")
          ? `(SELECT COUNT(*)::int FROM public.sociality_post_media m WHERE m.post_id = p.id::text)`
          : "0::int";
        const videoCountSql = mediaColumns.has("post_id") && mediaColumns.has("media_type")
          ? `(SELECT COUNT(*)::int FROM public.sociality_post_media m WHERE m.post_id = p.id::text AND LOWER(m.media_type) IN ('video','reel'))`
          : "0::int";
        const result = await client.query(
          `SELECT p.id,p.content,p.post_type,p.visibility,p.status,p.created_at,
                  u.username,u.display_name,
                  ${mediaCountSql} AS media_count,
                  ${videoCountSql} AS video_count
             FROM public.sociality_posts p
             LEFT JOIN public.sociality_users u ON u.id = p.author_id
            ORDER BY p.created_at DESC LIMIT 8`,
        );
        recentPosts = result.rows.map((row) => ({
          id: String(row.id), content: String(row.content || "").slice(0, 220), postType: row.post_type,
          visibility: row.visibility, status: row.status, createdAt: row.created_at,
          username: row.username || "membre", displayName: row.display_name || row.username || "Membre",
          mediaCount: asNumber(row.media_count), videoCount: asNumber(row.video_count),
        }));
      }

      let identityAudit = [];
      if (tables.has("sociality_identity_audit") && tables.has("sociality_users")) {
        const result = await client.query(
          `SELECT a.id,a.action,a.details,a.created_at,
                  actor.username AS actor_username,target.username AS target_username
             FROM public.sociality_identity_audit a
             LEFT JOIN public.sociality_users actor ON actor.id = a.actor_id
             LEFT JOIN public.sociality_users target ON target.id = a.target_user_id
            ORDER BY a.created_at DESC LIMIT 10`,
        );
        identityAudit = result.rows.map((row) => ({
          id: String(row.id), action: row.action, details: row.details || {}, createdAt: row.created_at,
          actorUsername: row.actor_username || "système", targetUsername: row.target_username || "compte supprimé",
        }));
      }

      const publicationSchema = await getSocialityPublicationSchemaStatus(client, { video: true });

      const mediaRequired = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT_URL_S3"];
      const mediaMissing = mediaRequired.filter((key) => !String(process.env[key] || "").trim());
      const mediaConfigured = mediaMissing.length === 0;
      // A live bucket write/read/delete is only run when an administrator explicitly refreshes
      // this overview. It confirms infrastructure readiness without exposing credentials.
      const probeRequested = new URL(request.url).searchParams.get("probe") === "1";
      const mediaProbe = probeRequested
        ? await probeMediaBucket().catch((error) => ({
            configured: mediaConfigured, ready: false, reason: error?.message || "Test du stockage indisponible",
          }))
        : { configured: mediaConfigured, ready: false, writable: false, readable: false, reason: "Test du bucket non lancé. Utilise le bouton de vérification pour effectuer un test réel." };

      return json({
        ok: true,
        actor: { username: actor.username, displayName: actor.display_name || actor.username, role },
        summary: {
          users: counts.users, activeUsers: usersActive, newUsers7d: usersNew7d,
          posts: counts.posts, publishedPosts: postsPublished, newPosts7d: postsNew7d,
          videoMedia, stories: counts.stories, comments: counts.comments, reactions: counts.reactions,
          follows: counts.follows, messages: counts.messages, sessions: counts.sessions,
          identityBadges: counts.identityBadges,
        },
        daily: await dailySeries(client, tables),
        recentUsers,
        recentPosts,
        identityAudit,
        system: {
          database: { connected: true, latencyMs: databaseLatencyMs, schema: "public" },
          sis: {
            ready: tables.has("sociality_user_identity_badges") && tables.has("sociality_identity_audit"),
            badgesTable: tables.has("sociality_user_identity_badges"),
            auditTable: tables.has("sociality_identity_audit"),
          },
          objectStorage: {
            provider: "Neon Object Storage", configured: mediaConfigured,
            ready: Boolean(mediaProbe?.ready), writable: Boolean(mediaProbe?.writable),
            readable: Boolean(mediaProbe?.readable), missing: mediaMissing,
            note: mediaProbe?.reason || null,
          },
          publicationSchema: {
            ...publicationSchema,
            migration: "V56_PUBLICATION_MEDIA_REPAIR",
            note: publicationSchema.ready
              ? "Schéma de publication photo/vidéo complet."
              : `Migration V56 requise : ${publicationSchema.missing.join(", ")}`,
          },
          availableTables: Object.fromEntries(TABLES.map((table) => [table, tables.has(table)])),
        },
        generatedAt: new Date().toISOString(),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_ADMIN_OVERVIEW_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Le tableau de bord administrateur est momentanément indisponible." }, 503);
  }
}
