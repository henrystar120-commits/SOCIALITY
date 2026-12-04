import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const migration = read("migrations/20261204_sociality_publication_repair_v56.sql");
const schema = read("src/lib/server/sociality-publish-schema.js");
const photo = read("src/app/api/posts/media-upload/route.js");
const video = read("src/app/api/posts/video-upload/route.js");
const admin = read("src/app/api/admin/overview/route.js");
const page = read("src/app/page.js");
const studio = read("src/app/video-studio-pro.jsx");
const api = read("src/lib/client/sociality-api.js");
const pkg = JSON.parse(read("package.json"));

const checks = [
  ["V56 migration is additive and transactional", /BEGIN;/i.test(migration) && /COMMIT;/i.test(migration) && /ADD COLUMN IF NOT EXISTS/i.test(migration) && !/\bDROP\s+(TABLE|COLUMN)\b/i.test(migration)],
  ["V56 adds both missing post permission columns", /ADD COLUMN IF NOT EXISTS download_allowed BOOLEAN NOT NULL DEFAULT FALSE/i.test(migration) && /ADD COLUMN IF NOT EXISTS premium_no_watermark_allowed BOOLEAN NOT NULL DEFAULT FALSE/i.test(migration)],
  ["V56 restores the complete durable video queue, settings, variants, workers and audit schema", /CREATE TABLE IF NOT EXISTS public\.sociality_video_jobs/i.test(migration) && /CREATE TABLE IF NOT EXISTS public\.sociality_video_settings/i.test(migration) && /CREATE TABLE IF NOT EXISTS public\.sociality_video_variants/i.test(migration) && /CREATE TABLE IF NOT EXISTS public\.sociality_video_workers/i.test(migration) && /CREATE TABLE IF NOT EXISTS public\.sociality_admin_audit/i.test(migration) && /sociality_video_jobs_one_active_media_v48_idx/i.test(migration)],
  ["Shared schema guard checks real public columns before upload", schema.includes("information_schema.columns") && schema.includes("SOCIALITY_PUBLICATION_SCHEMA_REQUIRED")],
  ["Photo upload validates schema before issuing upload tickets", photo.includes("assertSocialityPublicationSchema(client)") && photo.includes('body.action === "prepare"')],
  ["Studio video validates schema before issuing upload tickets", video.includes("assertSocialityPublicationSchema(client, { video: true })") && video.includes('body.action === "prepare"')],
  ["Feed and Reels read paths tolerate a missing optional flag until migration", read("src/app/api/posts/route.js").includes("to_jsonb(p)->>'download_allowed'") && read("src/app/api/reels/route.js").includes("to_jsonb(p)->>'download_allowed'")],
  ["Admin platform status exposes publication-schema readiness", admin.includes("publicationSchema") && page.includes("Schéma publication photo/vidéo")],
  ["Studio status preserves the API error code and reason", api.includes("error.code = payload?.code") && studio.includes("publishError?.code") && studio.includes("publishReason")],
  ["V56 checks run during prebuild and full project integrity checks", pkg.scripts.prebuild.includes("check-sociality-publication-v56.mjs") && pkg.scripts["check:sociality"].includes("check-sociality-publication-v56.mjs")],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_PUBLICATION_V56: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
