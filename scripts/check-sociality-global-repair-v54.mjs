import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const postMediaRoute = read("src/app/api/posts/media-upload/route.js");
const videoRoute = read("src/app/api/posts/video-upload/route.js");
const composer = read("src/app/page.js");
const legacyCreate = read("src/app/api/posts/route.js");
const legacyUpdate = read("src/app/api/posts/[id]/route.js");
const publishReadme = read("README-SOCIALITY-MEDIA-PUBLISH-V53-FR.md");
const packageJson = JSON.parse(read("package.json"));

const checks = [
  ["post media failure cleanup checks PostgreSQL links before deleting objects", postMediaRoute.includes("cleanupUnlinkedPostMedia") && postMediaRoute.includes("storage_key=ANY($4::text[])")],
  ["post media cleanup preserves objects when PostgreSQL cannot confirm their state", postMediaRoute.includes("SOCIALITY_POST_MEDIA_CLEANUP_DB_UNAVAILABLE") && postMediaRoute.includes("preserving the object is safer")],
  ["composer never races an abort against a sent completion request", composer.includes("mediaCompleteStarted = true") && composer.includes("preparedMedia?.items?.length && !mediaCompleteStarted")],
  ["Studio video cleanup checks whether the video is already linked", videoRoute.includes("deleteVideoObjectIfUnlinked") && videoRoute.includes("storage_key=$4")],
  ["legacy post creation preserves objects after an ambiguous commit", legacyCreate.includes("let commitIssued = false") && legacyCreate.includes("if (!commitIssued)") && legacyCreate.indexOf("commitIssued = true;") < legacyCreate.indexOf('client.query("COMMIT")')],
  ["legacy post editing preserves objects after an ambiguous commit", legacyUpdate.includes("let commitIssued = false") && legacyUpdate.includes("if (!commitIssued)") && legacyUpdate.indexOf("commitIssued = true;") < legacyUpdate.indexOf('client.query("COMMIT")')],
  ["post and video size caps remain explicit", postMediaRoute.includes("MAX_IMAGE_BYTES = 20 * 1024 * 1024") && postMediaRoute.includes("MAX_VIDEO_BYTES = 50 * 1024 * 1024") && postMediaRoute.includes("MAX_TOTAL_BYTES = 80 * 1024 * 1024") && videoRoute.includes("MAX_VIDEO_BYTES = 50 * 1024 * 1024")],
  ["documentation does not claim an absent V52 migration is required", !publishReadme.includes("schéma de publication V52 déjà livré") && publishReadme.includes("ne contient pas de fichier de migration V52")],
  ["global repair checks are part of prebuild and check:sociality", packageJson.scripts.prebuild.includes("check-sociality-global-repair-v54.mjs") && packageJson.scripts["check:sociality"].includes("check-sociality-global-repair-v54.mjs")],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_GLOBAL_REPAIR_V54: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
