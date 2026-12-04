import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const media = read("src/lib/server/sociality-media.js");
const postMedia = read("src/app/api/posts/media-upload/route.js");
const videoMedia = read("src/app/api/posts/video-upload/route.js");
const mediaRead = read("src/app/api/posts/media/[mediaId]/route.js");
const page = read("src/app/page.js");
const studio = read("src/app/video-studio-pro.jsx");
const packageJson = JSON.parse(read("package.json"));

const checks = [
  ["Neon upload verification retries bounded visibility delays", media.includes("waitForUploadedMediaObject") && media.includes("const delays = [350, 650, 1100, 1600, 2100, 2100, 2100]")],
  ["upload verification checks exact size and binary signature", media.includes("lastHead.size === expectedSize") && media.includes("mediaSignatureMatches(prefix, mimeType)")],
  ["normal image/video post completion uses upload verification retry", postMedia.includes("waitForUploadedMediaObject") && postMedia.includes("attempts: 7")],
  ["Studio video completion uses upload verification retry", videoMedia.includes("waitForUploadedMediaObject") && videoMedia.includes("attempts: 7")],
  ["media download API distinguishes missing object from size mismatch", mediaRead.includes("MEDIA_OBJECT_NOT_FOUND") && mediaRead.includes("MEDIA_OBJECT_SIZE_MISMATCH")],
  ["storage PUT errors expose Neon error code/message", page.includes("describeStorageUploadResponse") && page.includes("xhr?.responseText") && page.includes("storage:write")],
  ["SOCIALITY notifications remain visible for nine seconds", page.includes('setTimeout(() => setToast(""), 9000)')],
  ["notification message supports line wrapping and manual dismissal", page.includes("whitespace-normal break-words") && page.includes("Fermer le message")],
  ["Studio can rebuild a missing File from the still-valid export URL", studio.includes("fetch(exportUrl)") && studio.includes("new File([blob]")],
  ["V55 checks are included in prebuild and full integrity checks", packageJson.scripts.prebuild.includes("check-sociality-publish-v55.mjs") && packageJson.scripts["check:sociality"].includes("check-sociality-publish-v55.mjs")],
  ["V54 protection against deleting an already-linked media object remains", postMedia.includes("cleanupUnlinkedPostMedia") && videoMedia.includes("deleteVideoObjectIfUnlinked")],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_PUBLISH_V55: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
