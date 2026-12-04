import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import {
  deleteMediaObject,
  deleteProcessedVideoObjects,
} from "../../../../../lib/server/sociality-media.js";
import {
  normalizeSocialityRole,
  writeAdminAudit,
} from "../../../../../lib/server/sociality-video.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MANAGE_ROLES = new Set(["admin", "super_admin"]);
const CONFIRMATION_TEXT = "SUPPRIMER TOUTES LES PUBLICATIONS";
const OBJECT_STORAGE_PROVIDERS = new Set([
  "r2",
  "neon",
  "s3",
  "object_storage",
  "neon_object_storage",
]);

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function requireManager(request, client) {
  const actor = await currentUser(request, client);
  if (!actor) return { response: json({ ok: false, error: "Connexion requise." }, 401) };
  const role = normalizeSocialityRole(actor.role);
  if (!MANAGE_ROLES.has(role)) {
    return {
      response: json(
        { ok: false, error: "Cette opération est réservée aux administrateurs SOCIALITY." },
        403,
      ),
    };
  }
  return { actor, role };
}

async function readCounts(client) {
  const [posts, media, photos, videos, comments, reactions] = await Promise.all([
    client.query("SELECT COUNT(*)::int AS count FROM public.sociality_posts"),
    client.query("SELECT COUNT(*)::int AS count FROM public.sociality_post_media"),
    client.query(
      "SELECT COUNT(*)::int AS count FROM public.sociality_post_media WHERE LOWER(media_type) = 'image'",
    ),
    client.query(
      "SELECT COUNT(*)::int AS count FROM public.sociality_post_media WHERE LOWER(media_type) IN ('video','reel')",
    ),
    client.query("SELECT COUNT(*)::int AS count FROM public.sociality_comments"),
    client.query("SELECT COUNT(*)::int AS count FROM public.sociality_reactions"),
  ]);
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
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        const item = items[index];
        try {
          await callback(item);
          succeeded += 1;
        } catch (error) {
          failed.push({ item, code: String(error?.code || "STORAGE_DELETE_FAILED") });
        }
      }
    },
  );
  await Promise.all(runners);
  return { succeeded, failed };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const access = await requireManager(request, client);
      if (access.response) return access.response;
      const counts = await readCounts(client);
      return json({
        ok: true,
        counts,
        scope: "posts_photos_videos_reels",
        note: "Les Stories, comptes, profils, messages, abonnements et médias de profil ne sont pas concernés.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_GLOBAL_POST_PURGE_PREVIEW_FAILED", {
      code: error?.code || "UNKNOWN",
    });
    return json(
      { ok: false, error: "Impossible de préparer l'aperçu des publications à supprimer." },
      503,
    );
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) {
    return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Confirmation invalide." }, 400);
  }

  const confirmation = String(body?.confirmation || "").trim();
  const expectedPostCount = Number(body?.expectedPostCount);
  if (confirmation !== CONFIRMATION_TEXT) {
    return json({ ok: false, error: "La phrase de confirmation ne correspond pas." }, 400);
  }
  if (!Number.isSafeInteger(expectedPostCount) || expectedPostCount < 0) {
    return json({ ok: false, error: "Aperçu invalide. Recharge la page avant de confirmer." }, 400);
  }

  try {
    return await db(async (client) => {
      const access = await requireManager(request, client);
      if (access.response) return access.response;
      const actor = access.actor;

      await client.query("BEGIN");
      let cleanupKeys = [];
      let cleanupPrefixes = [];
      let deleted = null;

      try {
        // Block concurrent publication/media writes until this transaction commits.
        // This prevents a post from being inserted halfway through the global purge.
        await client.query(
          `LOCK TABLE public.sociality_posts, public.sociality_post_media,
                     public.sociality_comments, public.sociality_reactions
             IN SHARE ROW EXCLUSIVE MODE`,
        );

        // Lock every publication, including older soft-deleted rows. This makes
        // the count preview a compare-and-swap guard against newly added posts.
        const postRows = await client.query(
          `SELECT id FROM public.sociality_posts ORDER BY id FOR UPDATE`,
        );
        const postIds = postRows.rows.map((row) => String(row.id));
        if (postIds.length !== expectedPostCount) {
          await client.query("ROLLBACK");
          return json(
            {
              ok: false,
              code: "POST_COUNT_CHANGED",
              error: "Le nombre de publications a changé depuis l'aperçu. Recharge la page avant de confirmer.",
              currentPostCount: postIds.length,
            },
            409,
          );
        }

        const beforeCounts = await readCounts(client);
        const mediaRows = postIds.length
          ? (await client.query(
              `SELECT id, owner_id::text AS owner_id, post_id::text AS post_id,
                      media_type, storage_provider, storage_key
                 FROM public.sociality_post_media
                WHERE post_id::text = ANY($1::text[])
                FOR UPDATE`,
              [postIds],
            )).rows
          : [];
        const mediaIds = mediaRows.map((row) => String(row.id));

        const jobRows = mediaIds.length
          ? (await client.query(
              `SELECT id, owner_id::text AS owner_id, post_id::text AS post_id,
                      media_id::text AS media_id, manifest_key
                 FROM public.sociality_video_jobs
                WHERE media_id::text = ANY($1::text[])
                FOR UPDATE`,
              [mediaIds],
            )).rows
          : [];
        const jobIds = jobRows.map((row) => String(row.id));

        const variantRows = mediaIds.length
          ? (await client.query(
              `SELECT object_key
                 FROM public.sociality_video_variants
                WHERE media_id::text = ANY($1::text[])
                   OR job_id::text = ANY($2::text[])
                FOR UPDATE`,
              [mediaIds, jobIds],
            )).rows
          : [];

        const exportTable = await client.query(
          "SELECT to_regclass('public.sociality_media_export_jobs') IS NOT NULL AS present",
        );
        const exportRows = postIds.length && exportTable.rows[0]?.present
          ? (await client.query(
              `SELECT object_key
                 FROM public.sociality_media_export_jobs
                WHERE post_id::text = ANY($1::text[])
                FOR UPDATE`,
              [postIds],
            )).rows
          : [];

        const mediaObjectKeys = mediaRows
          .filter((row) => OBJECT_STORAGE_PROVIDERS.has(String(row.storage_provider || "").toLowerCase()))
          .map((row) => String(row.storage_key || "").trim())
          .filter(Boolean);
        const jobObjectKeys = jobRows.map((row) => String(row.manifest_key || "").trim()).filter(Boolean);
        const variantObjectKeys = variantRows.map((row) => String(row.object_key || "").trim()).filter(Boolean);
        const exportObjectKeys = exportRows.map((row) => String(row.object_key || "").trim()).filter(Boolean);
        cleanupKeys = [...new Set([
          ...mediaObjectKeys,
          ...jobObjectKeys,
          ...variantObjectKeys,
          ...exportObjectKeys,
        ])];
        cleanupPrefixes = [...new Set(jobRows
          .filter((job) => job.id && job.owner_id && job.post_id && job.media_id)
          .map((job) => `processed/${job.owner_id}/${job.post_id}/${job.media_id}/${job.id}/`))];

        // These interaction tables are exclusively attached to feed posts.
        // Clear them globally so historical orphaned interactions are removed too.
        const removedComments = await client.query("DELETE FROM public.sociality_comments");
        const removedReactions = await client.query("DELETE FROM public.sociality_reactions");

        if (postIds.length) {
          // Stop queue entries before removing their media rows. A running V59
          // worker treats a missing job as cancelled and cleans its own prefix.
          if (jobIds.length) {
            await client.query(
              `UPDATE public.sociality_video_jobs
                  SET cancel_requested = TRUE, updated_at = NOW()
                WHERE id::text = ANY($1::text[])`,
              [jobIds],
            );
          }

          await client.query(
            `DELETE FROM public.sociality_post_media WHERE post_id::text = ANY($1::text[])`,
            [postIds],
          );
          const removedPosts = await client.query(
            `DELETE FROM public.sociality_posts WHERE id::text = ANY($1::text[]) RETURNING id`,
            [postIds],
          );
          if (removedPosts.rowCount !== postIds.length) {
            throw Object.assign(new Error("POST_PURGE_COUNT_MISMATCH"), {
              code: "POST_PURGE_COUNT_MISMATCH",
            });
          }
        }

        deleted = {
          posts: postIds.length,
          media: mediaRows.length,
          photos: mediaRows.filter((row) => String(row.media_type).toLowerCase() === "image").length,
          videos: mediaRows.filter((row) => ["video", "reel"].includes(String(row.media_type).toLowerCase())).length,
          comments: Number(removedComments.rowCount || 0),
          reactions: Number(removedReactions.rowCount || 0),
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
          {
            ...deleted,
            scope: "all posts, feed photos, feed videos and reels",
            storiesPreserved: true,
            accountsPreserved: true,
          },
        );

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }

      // Binary objects are deleted only after PostgreSQL confirms the purge.
      // Prefix deletion catches HLS segments and the progressive MP4 derivative.
      const prefixResult = await runWithConcurrency(
        cleanupPrefixes,
        4,
        (prefix) => deleteProcessedVideoObjects(prefix),
      );
      const coveredKeys = cleanupKeys.filter((key) =>
        cleanupPrefixes.some((prefix) => key.startsWith(prefix)),
      );
      const standaloneKeys = cleanupKeys.filter((key) => !coveredKeys.includes(key));
      const objectResult = await runWithConcurrency(
        standaloneKeys,
        8,
        (key) => deleteMediaObject(key),
      );
      const cleanupFailed = prefixResult.failed.length + objectResult.failed.length;

      return json({
        ok: true,
        deleted,
        storageCleanup: {
          prefixesDeleted: prefixResult.succeeded,
          objectsDeleted: objectResult.succeeded,
          pending: cleanupFailed,
        },
        warning: cleanupFailed
          ? "Les publications ont été supprimées de PostgreSQL, mais certains fichiers du stockage n'ont pas pu être supprimés. Consulte les logs Vercel avant de relancer le nettoyage."
          : "Toutes les publications et tous les médias associés ont été supprimés.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_GLOBAL_POST_PURGE_FAILED", {
      code: error?.code || "UNKNOWN",
      constraint: error?.constraint || null,
    });
    return json(
      {
        ok: false,
        code: error?.code || "POST_PURGE_FAILED",
        error:
          error?.code === "42P01"
            ? "Une table média ou vidéo manque dans Neon. Aucune purge confirmée : vérifie les migrations V48, V51 et V56."
            : "La suppression globale n'a pas été confirmée. Vérifie les logs Vercel avant de réessayer.",
      },
      503,
    );
  }
}
