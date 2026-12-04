import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const checks = [];
const assert = (name, condition) => {
  checks.push({ name, passed: Boolean(condition) });
  if (!condition) console.error(`FAIL ${name}`);
};

const migration = read("migrations/20261204_sociality_feed_sync_v62.sql");
const posts = read("src/app/api/posts/route.js");
const reels = read("src/app/api/reels/route.js");
const deleteRoute = read("src/app/api/posts/[id]/route.js");
const mediaRoute = read("src/app/api/posts/media/[mediaId]/route.js");
const videoAccess = read("src/lib/server/sociality-video.js");
const videoStream = read("src/app/api/video/stream/[mediaId]/route.js");
const diagnostics = read("src/lib/server/sociality-diagnostics.js");
const page = read("src/app/page.js");
const health = read("src/app/api/health/feed/route.js");

assert("V62 migration is transactional", migration.includes("BEGIN;") && migration.includes("COMMIT;"));
assert("V62 migration checks the core session relation", migration.includes("to_regclass('public.sociality_sessions')"));
assert("V62 migration adds soft-delete metadata without deleting content", migration.includes("ADD COLUMN IF NOT EXISTS deleted_at") && !/\b(?:DROP\s+TABLE|TRUNCATE|DELETE\s+FROM)\b/i.test(migration));
assert("V62 migration keeps media objects untouched", /Original objects remain untouched/i.test(migration));
assert("V62 restores the legacy BYTEA compatibility column without rewriting media", /ADD COLUMN IF NOT EXISTS media_data BYTEA/i.test(migration));
assert("V62 migration provisions the feed adjunct relations", ["sociality_user_identity_badges", "sociality_profile_field_privacy", "sociality_post_saves", "sociality_post_shares", "sociality_video_jobs"].every((name) => migration.includes(name)));
assert("V62 adds indexes for stable feed pagination and post-media lookup", migration.includes("sociality_posts_feed_cursor_v62_idx") && migration.includes("sociality_post_media_post_v62_idx"));
assert("Posts route reports missing relations before the feed query", posts.includes("findMissingPublicRelations") && posts.includes("missingRelations"));
assert("Reels route reports missing relations before the feed query", reels.includes("findMissingPublicRelations") && reels.includes("missingRelations"));
assert("Feed routes report missing columns", posts.includes("findMissingPublicColumns") && reels.includes("findMissingPublicColumns"));
assert("Posts route supports stable cursor pagination", posts.includes("cursor.createdAt") && posts.includes("nextCursor") && posts.includes("p.created_at,p.id::text"));
assert("Reels route supports stable cursor pagination", reels.includes("cursor.createdAt") && reels.includes("nextCursor") && reels.includes("p.created_at,p.id::text"));
assert("Posts and Reels exclude soft-deleted rows", posts.includes("p.deleted_at IS NULL") && reels.includes("p.deleted_at IS NULL"));
assert("Delete route uses idempotent soft deletion", deleteRoute.includes("SET deleted_at=COALESCE(deleted_at,NOW())") && deleteRoute.includes("alreadyDeleted"));
const deleteMethod = deleteRoute.slice(deleteRoute.indexOf("export async function DELETE"));
assert("Delete route preserves original media rows and object keys", !/DELETE\s+FROM\s+public\.sociality_post_media/i.test(deleteMethod) && !deleteMethod.includes("deleteMediaObject"));
assert("Media route rejects soft-deleted parent posts", mediaRoute.includes("p.deleted_at IS NULL"));
assert("Media route prefers a storage key when the provider marker is absent and preserves legacy BYTEA", mediaRoute.includes("const usesObjectStorage = !isLegacyBytea && Boolean(row.storage_key)"));
assert("Video route rejects soft-deleted parent posts", videoAccess.includes("p.deleted_at IS NULL"));
assert("Video resolver accepts video MIME types and historical Reel media labels", videoAccess.includes("IN ('video','reel')") && videoAccess.includes("LIKE 'video/%'"));
assert("Optimized video variants fall back to a valid original object", videoStream.includes("HLS_PLAYLIST_NOT_FOUND") && videoStream.includes("row.storage_key && await headMediaObject(row.storage_key)"));
assert("Missing or unfinished transcodes also fall back to the source video", videoStream.includes("row.job_status !== 'completed' || !row.manifest_key") && videoStream.includes("stage: 'source_and_variant'"));
assert("Video stream errors expose structured PostgreSQL diagnostics", videoStream.includes("postgresDiagnostic(error)"));
assert("Legacy BYTEA media can be selected instead of always null", mediaRoute.includes("THEN m.media_data ELSE NULL::bytea END AS media_data") && migration.includes("ADD COLUMN IF NOT EXISTS media_data BYTEA"));
assert("Missing object metadata size is not treated as missing media", /rawSize == null \|\| rawSize === "" \? null : Number\(rawSize\)/.test(read("src/lib/server/sociality-media.js")));
assert("Diagnostics identifies missing PostgreSQL relations and columns", diagnostics.includes("to_regclass") && diagnostics.includes("information_schema.columns"));
assert("Feed refresh preserves loaded content during failure and applies canonical snapshots", page.includes("SOCIALITY_FEED_REFRESH_FAILED") && page.includes("current.filter((post) => !post.serverBacked)"));
assert("Home feed has pull-to-refresh, periodic sync, and cursor pagination", page.includes("pullToRefreshStartRef") && page.includes("45_000") && page.includes("loadMoreServerPosts"));
assert("Reels refresh preserves currently playing Reel when it remains in the snapshot", page.includes("reelsRefreshInFlightRef.current = true") && page.includes("preservedIndex"));
assert("Active Reels refresh automatically on a visible-page interval", page.includes("includeReels: page === \"Réels\" && !reelPaused") && page.includes("45_000"));
assert("Open comments and reaction/save state are refreshed from server", page.includes("openCommentPostIds") && page.includes("setSaved((current)"));
assert("Admin feed diagnostic endpoint is present", health.includes("missingRelations") && health.includes("missingColumns"));

const failed = checks.filter((item) => !item.passed);
console.log(`SOCIALITY V62 source checks: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
