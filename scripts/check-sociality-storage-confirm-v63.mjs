import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const helper = read("src/lib/server/sociality-media.js");
const postUpload = read("src/app/api/posts/media-upload/route.js");
const videoUpload = read("src/app/api/posts/video-upload/route.js");
const checks = [
  ["shared delayed verifier is exported", helper.includes("export async function waitForUploadedMediaObject(")],
  ["verifier performs HEAD", helper.includes("headMediaObject(key)")],
  ["verifier reads binary prefix", helper.includes("getMediaObjectPrefix(key, 16)")],
  ["verifier validates actual media signature", helper.includes("mediaSignatureMatches(prefix, mimeType)")],
  ["verifier uses bounded retry/backoff", helper.includes("totalAttempts") && helper.includes("setTimeout(resolve, delays[")],
  ["photo/video composer imports delayed verifier", postUpload.includes("waitForUploadedMediaObject")],
  ["photo/video completion awaits delayed verifier", /await\s+waitForUploadedMediaObject\s*\(/.test(postUpload)],
  ["video upload imports delayed verifier", videoUpload.includes("waitForUploadedMediaObject")],
  ["video completion awaits delayed verifier", /await\s+waitForUploadedMediaObject\s*\(/.test(videoUpload)],
  ["inconclusive Neon visibility preserves uploaded objects for retry", postUpload.includes("preserveForStorageRetry") && videoUpload.includes("preserveForStorageRetry")],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY V63 STORAGE CONFIRM: ${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
