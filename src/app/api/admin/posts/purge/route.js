import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { deleteMediaObject, deleteProcessedVideoObjects } from "../../../../../lib/server/sociality-media.js";
import { normalizeSocialityRole, writeAdminAudit } from "../../../../../lib/server/sociality-video.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MANAGE_ROLES = new Set(["admin", "super_admin"]);
const CONFIRMATION_TEXT = "SUPPRIMER TOUTES LES PUBLICATIONS";
const STORAGE_PROVIDERS = new Set(["r2", "neon", "s3", "object_storage", "neon_object_storage"]);
const OPTIONAL_TABLES = [
  "sociality_comments",
  "sociality_reactions",
  "sociality_post_saves",
  "sociality_post_shares",
  "sociality_discover_hidden_posts",
  "sociality_media_export_jobs",
  "sociality_video_jobs",
  "sociality_video_variants",
];

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

async function relationExists(client, name) {
  const result = await client.query("SELECT to_regclass($1) IS NOT NULL AS present", [`public.${name}`]);
  return result.rows[0]?.present === true;
}

async function requireManager(request, client) {
  const actor = await currentUser(request, client);
  if (!actor) return { response: json({ ok: false, error: "Connexion requise." }, 401) };
  const role = normalizeSocialityRole(actor.role);
  if (!MANAGE_ROLES.has(role)) {
    return { response: json({ ok: false, error: "Cette opération est réservée aux administrateurs SOCIALITY." }, 403) };
  }
  return { actor, role };
}

async function readCounts(client, has) {
  const posts = await client.query("SELECT COUNT(*)::int AS count FROM public.sociality_posts");
  const media = has.sociality_post_media
    ? await client.query("SELECT COUNT(*)::int AS count FROM public.sociality_post_media")
    : { rows: [{ count: 0 }] };
  const photos = has.sociality_post_media
    ? await client.query("SELECT COUNT(*)::int AS count FROM public.sociality_post_media WHERE LOWER(COALESCE(media_type,'')) IN ('image','photo')")
    : { rows: [{ count: 0 }] };
  const videos = has.sociality_post_media
    ? await client.query("SELECT COUNT(*)::int AS count FROM public.sociality_post_media WHERE LOWER(COALESCE(media_type,'')) IN ('video','reel') OR LOWER(COALESCE(mime_type,'')) LIKE 'video/%'")
    : { rows: [{ count: 0 }] };
  const comments = has.sociality_comments
    ? await client.query("SELECT COUNT(*)::int AS count FROM public.sociality_comments")
    : { rows: [{ count: 0 }] };
  const reactions = has.sociality_reactions
    ? await client.query("SELECT COUNT(*)::int AS count FROM public.sociality_reactions")
    : { rows: [{ count: 0 }] };
  return {
    posts: Number(posts.rows[0]?.count || 0),
    media: Number(media.rows[0]?.count || 0),
    photos: Number(photos.rows[0]?.count || 0),
    videos: Number(videos.rows[0]?.count || 0),
    comments: Number(comments.rows[0]?.count || 0),
    reactions: Number(reactions.rows[0]?.count || 0),
  };
}

async function runWithConcurrency(items, concurrency, callback) {
  let nextIndex = 0;
  let succeeded = 0;
  const failed = [];
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const item = items[nextIndex++];
      try {
        await callback(item);
        succeeded += 1;
      } catch (error) {
        failed.push({ item, code: String(error?.code || "STORAGE_DELETE_FAILED") });
      }
    }
  });
  await Promise.all(runners);
  return { succeeded, failed };
}

async function getPostChildReferences(client) {
  // Discover every one-column FK that points to sociality_posts. This avoids
  // hard-coding an incomplete list of add-on tables and deleting the parent first.
  const result = await client.query(
    `SELECT child_ns.nspname AS schema_name, child.relname AS table_name, child_col.attname AS column_name
       FROM pg_constraint fk
       JOIN pg_class child ON child.oid=fk.conrelid
       JOIN pg_namespace child_ns ON child_ns.oid=child.relnamespace
       JOIN LATERAL unnest(fk.conkey) WITH ORDINALITY AS child_key(attnum, ordinality) ON TRUE
       JOIN pg_attribute child_col ON child_col.attrelid=child.oid AND child_col.attnum=child_key.attnum
      WHERE fk.contype='f'
        AND fk.confrelid='public.sociality_posts'::regclass
        AND child_ns.nspname='public'
        AND child.oid <> 'public.sociality_posts'::regclass
        AND cardinality(fk.conkey)=1
      ORDER BY CASE child.relname
        WHEN 'sociality_media_export_jobs' THEN 1
        WHEN 'sociality_comments' THEN 2
        WHEN 'sociality_reactions' THEN 3
        WHEN 'sociality_post_saves' THEN 4
        WHEN 'sociality_post_shares' THEN 5
        WHEN 'sociality_discover_hidden_posts' THEN 6
        WHEN 'sociality_post_media' THEN 90
        ELSE 50 END, child.relname`,
  );
  return result.rows;
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const access = await requireManager(request, client);
      if (access.response) return access.response;
      const core = ["sociality_posts", "sociality_users"];
      const coreCheck = await Promise.all(core.map(async (name) => [name, await relationExists(client, name)]));
      const missingCore = coreCheck.filter(([, present]) => !present).map(([name]) => name);
      if (missingCore.length) {
        return json({ ok: false, code: "PURGE_CORE_SCHEMA_MISSING", missingRelations: missingCore,
          error: "Le schéma principal manque dans Neon. Aucune suppression n'a été lancée." }, 503);
      }
      const names = ["sociality_post_media", ...OPTIONAL_TABLES];
      const entries = await Promise.all(names.map(async (name) => [name, await relationExists(client, name)]));
      const has = Object.fromEntries(entries);
      const counts = await readCounts(client, has);
      return json({
        ok: true,
        counts,
        scope: "all_feed_posts_photos_videos_reels",
        missingOptionalRelations: names.filter((name) => !has[name]),
        note: "Les comptes, profils, avatars, bannières, abonnements, messages et Stories sont conservés.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_GLOBAL_POST_PURGE_PREVIEW_FAILED", {
      code: error?.code || "UNKNOWN",
      relation: error?.table || null,
      message: String(error?.message || "").slice(0, 300),
    });
    return json({ ok: false, error: "Impossible de préparer l'aperçu. Consulte les logs Vercel pour le diagnostic." }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Confirmation invalide." }, 400);
  }

  if (String(body?.confirmation || "").trim() !== CONFIRMATION_TEXT) {
    return json({ ok: false, error: "La phrase de confirmation ne correspond pas." }, 400);
  }
  const expectedPostCount = Number(body?.expectedPostCount);
  if (!Number.isSafeInteger(expectedPostCount) || expectedPostCount < 0) {
    return json({ ok: false, error: "Aperçu invalide. Recharge la page avant de confirmer." }, 400);
  }

  try {
    return await db(async (client) => {
      const access = await requireManager(request, client);
      if (access.response) return access.response;
      const actor = access.actor;

      const core = ["sociality_posts", "sociality_users"];
      const coreCheck = await Promise.all(core.map(async (name) => [name, await relationExists(client, name)]));
      const missingCore = coreCheck.filter(([, present]) => !present).map(([name]) => name);
      if (missingCore.length) {
        return json({ ok: false, code: "PURGE_CORE_SCHEMA_MISSING", missingRelations: missingCore,
          error: "Le schéma principal manque dans Neon. Aucune suppression n'a été lancée." }, 503);
      }
      const relationNames = ["sociality_post_media", ...OPTIONAL_TABLES];
      const entries = await Promise.all(relationNames.map(async (name) => [name, await relationExists(client, name)]));
      const has = Object.fromEntries(entries);
      const missingOptionalRelations = relationNames.filter((name) => !has[name]);

      await client.query("BEGIN");
      let cleanupKeys = [];
      let cleanupPrefixes = [];
      let deleted = null;
      try {
        const childRefs = await getPostChildReferences(client);
        const lockNames = [...new Set([
          "sociality_posts",
          ...relationNames.filter((name) => has[name]),
          ...childRefs.map((ref) => String(ref.table_name)),
        ])];
        const lockTables = lockNames.map((name) => `public.${quoteIdentifier(name)}`);
        await client.query(`LOCK TABLE ${lockTables.join(", ")} IN SHARE ROW EXCLUSIVE MODE`);

        const postRows = await client.query("SELECT id::text AS id FROM public.sociality_posts ORDER BY id FOR UPDATE");
        const postIds = postRows.rows.map((row) => String(row.id));
        if (postIds.length !== expectedPostCount) {
          await client.query("ROLLBACK");
          return json({
            ok: false,
            code: "POST_COUNT_CHANGED",
            error: "Le nombre de publications a changé depuis l'aperçu. Recharge la page avant de confirmer.",
            currentPostCount: postIds.length,
          }, 409);
        }

        const beforeCounts = await readCounts(client, has);
        // Global reset also sweeps orphaned media metadata left by earlier
        // interrupted/legacy deletions, not only rows still linked to a post.
        const mediaRows = has.sociality_post_media
          ? (await client.query(
              `SELECT id::text AS id,owner_id::text AS owner_id,post_id::text AS post_id,
                      media_type,storage_provider,storage_key
                 FROM public.sociality_post_media ORDER BY id FOR UPDATE`,
            )).rows
          : [];
        const mediaIds = mediaRows.map((row) => String(row.id));

        const jobRows = has.sociality_video_jobs
          ? (await client.query(
              `SELECT id::text AS id,owner_id::text AS owner_id,post_id::text AS post_id,
                      media_id::text AS media_id,manifest_key
                 FROM public.sociality_video_jobs ORDER BY created_at FOR UPDATE`,
            )).rows
          : [];
        const jobIds = jobRows.map((row) => String(row.id));

        const variantRows = has.sociality_video_variants
          ? (await client.query(`SELECT object_key FROM public.sociality_video_variants FOR UPDATE`)).rows
          : [];
        const exportRows = has.sociality_media_export_jobs
          ? (await client.query(`SELECT object_key FROM public.sociality_media_export_jobs FOR UPDATE`)).rows
          : [];

        const mediaObjectKeys = mediaRows
          .filter((row) => STORAGE_PROVIDERS.has(String(row.storage_provider || "").toLowerCase()))
          .map((row) => String(row.storage_key || "").trim()).filter(Boolean);
        cleanupKeys = [...new Set([
          ...mediaObjectKeys,
          ...jobRows.map((row) => String(row.manifest_key || "").trim()).filter(Boolean),
          ...variantRows.map((row) => String(row.object_key || "").trim()).filter(Boolean),
          ...exportRows.map((row) => String(row.object_key || "").trim()).filter(Boolean),
        ])];
        cleanupPrefixes = [...new Set(jobRows
          .filter((job) => job.id && job.owner_id && job.post_id && job.media_id)
          .map((job) => `processed/${job.owner_id}/${job.post_id}/${job.media_id}/${job.id}/`))];

        if (has.sociality_video_jobs) {
          await client.query(`UPDATE public.sociality_video_jobs SET cancel_requested=TRUE,updated_at=NOW()`);
        }
        if (has.sociality_video_variants) await client.query(`DELETE FROM public.sociality_video_variants`);
        if (has.sociality_video_jobs) await client.query(`DELETE FROM public.sociality_video_jobs`);

        // Delete every direct FK-dependent row discovered from PostgreSQL itself.
        // Also delete known non-FK legacy links, but only from this feed's tables.
        const knownHandled = new Set();
        if (has.sociality_media_export_jobs) {
          await client.query("DELETE FROM public.sociality_media_export_jobs");
          knownHandled.add("sociality_media_export_jobs");
        }
        for (const ref of childRefs) {
          const tableName = String(ref.table_name);
          const columnName = String(ref.column_name);
          if (knownHandled.has(tableName)) continue;
          const qualified = `${quoteIdentifier(ref.schema_name)}.${quoteIdentifier(tableName)}`;
          await client.query(`DELETE FROM ${qualified} WHERE ${quoteIdentifier(columnName)}::text=ANY($1::text[])`, [postIds]);
          knownHandled.add(tableName);
        }
        // These tables contain feed-only interactions. Clear them globally so
        // orphan rows from earlier partial purges cannot survive a reset.
        for (const table of ["sociality_comments", "sociality_reactions", "sociality_post_saves", "sociality_post_shares", "sociality_discover_hidden_posts"]) {
          if (has[table]) await client.query(`DELETE FROM public.${quoteIdentifier(table)}`);
        }
        if (has.sociality_media_export_jobs) await client.query("DELETE FROM public.sociality_media_export_jobs");
        if (has.sociality_post_media) await client.query("DELETE FROM public.sociality_post_media");

        const removedPosts = await client.query("DELETE FROM public.sociality_posts RETURNING id");
        const deletedPostCount = Number(removedPosts.rowCount || 0);
        if (deletedPostCount !== postIds.length) {
          throw Object.assign(new Error("POST_PURGE_COUNT_MISMATCH"), { code: "POST_PURGE_COUNT_MISMATCH" });
        }

        deleted = {
          posts: deletedPostCount,
          media: mediaRows.length,
          photos: mediaRows.filter((row) => ["image", "photo"].includes(String(row.media_type || "").toLowerCase())).length,
          videos: mediaRows.filter((row) => ["video", "reel"].includes(String(row.media_type || "").toLowerCase()) || String(row.media_type || "").toLowerCase().includes("video")).length,
          comments: beforeCounts.comments,
          reactions: beforeCounts.reactions,
          videoJobs: jobRows.length,
          videoVariants: variantRows.length,
          storageObjectsQueuedForDeletion: cleanupKeys.length,
          storagePrefixesQueuedForDeletion: cleanupPrefixes.length,
        };

        await writeAdminAudit(
          client,
          actor,
          "all_publications_purged",
          "sociality_publications",
          null,
          beforeCounts,
          { ...deleted, scope: "all feed posts, photos, videos and reels", storiesPreserved: true, accountsPreserved: true },
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }

      const prefixResult = await runWithConcurrency(cleanupPrefixes, 4, (prefix) => deleteProcessedVideoObjects(prefix));
      const coveredKeys = cleanupKeys.filter((key) => cleanupPrefixes.some((prefix) => key.startsWith(prefix)));
      const standaloneKeys = cleanupKeys.filter((key) => !coveredKeys.includes(key));
      const objectResult = await runWithConcurrency(standaloneKeys, 8, (key) => deleteMediaObject(key));
      const pending = prefixResult.failed.length + objectResult.failed.length;

      return json({
        ok: true,
        deleted,
        missingOptionalRelations,
        storageCleanup: {
          prefixesDeleted: prefixResult.succeeded,
          objectsDeleted: objectResult.succeeded,
          pending,
        },
        warning: pending
          ? "Les publications ont été retirées de PostgreSQL, mais certains objets restent à nettoyer dans Neon Object Storage. Consulte les logs Vercel."
          : "Toutes les publications, photos, vidéos et références associées ont été supprimées.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_GLOBAL_POST_PURGE_FAILED", {
      code: error?.code || "UNKNOWN",
      relation: error?.table || null,
      constraint: error?.constraint || null,
      message: String(error?.message || "").slice(0, 400),
    });
    return json({
      ok: false,
      code: error?.code || "POST_PURGE_FAILED",
      relation: error?.table || null,
      error: error?.code === "42P01"
        ? "Une table requise manque dans Neon. Son nom est consigné dans les logs Vercel ; aucune confirmation de purge n'a été envoyée."
        : error?.code === "23503"
          ? "Une dépendance empêche la suppression. La transaction a été annulée et les publications sont conservées."
          : "La suppression globale n'a pas été confirmée. Consulte les logs Vercel avant de réessayer.",
    }, 503);
  }
}
