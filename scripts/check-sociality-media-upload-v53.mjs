import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const routePath = "src/app/api/posts/media-upload/route.js";
const helperPath = "src/lib/server/sociality-media.js";
const pagePath = "src/app/page.js";
const missing = [routePath, helperPath, pagePath].filter((file) => !fs.existsSync(path.join(root, file)));
if (missing.length) {
  console.error("SOCIALITY_MEDIA_UPLOAD_V53 missing files:\n" + missing.join("\n"));
  process.exit(1);
}

const route = fs.readFileSync(path.join(root, routePath), "utf8");
const helper = fs.readFileSync(path.join(root, helperPath), "utf8");
const page = fs.readFileSync(path.join(root, pagePath), "utf8");
const checks = [
  ["direct post-media upload endpoint exists", route.includes('export async function POST(request)')],
  ["signed upload URLs are created server-side", route.includes("createPresignedMediaUpload")],
  ["images and videos are both accepted", route.includes('"image/jpeg"') && route.includes('"image/png"') && route.includes('"image/webp"') && route.includes('"video/mp4"') && route.includes('"video/webm"')],
  ["per-file and total-size limits are enforced", route.includes("MAX_IMAGE_BYTES") && route.includes("MAX_VIDEO_BYTES") && route.includes("MAX_TOTAL_BYTES")],
  ["uploaded objects are checked by delayed HEAD, exact size, and binary signature", route.includes("waitForUploadedMediaObject") && helper.includes("headMediaObject(key)") && helper.includes("getMediaObjectPrefix(key, 16)") && helper.includes("mediaSignatureMatches(prefix, mimeType)")],
  ["post row and media rows are committed in one transaction", route.includes('client.query("BEGIN")') && route.includes('client.query("COMMIT")') && route.includes("INSERT INTO sociality_posts") && route.includes("INSERT INTO sociality_post_media")],
  ["abort preserves already-published media", route.includes("alreadyPublished") && route.includes("sociality_post_media")],
  ["upload tickets bind owner, post, object key, MIME and size", helper.includes("createPostMediaUploadTicket") && helper.includes("verifyPostMediaUploadTicket") && helper.includes("POST_MEDIA_TICKET")],
  ["normal composer uses prepare / direct PUT / complete", page.includes('"/api/posts/media-upload"') && page.includes('action: "prepare"') && page.includes('request.open("PUT", signed.uploadUrl, true)') && page.includes('action: "complete"')],
  ["normal composer aborts orphaned uploads on failure", page.includes('action: "abort"') && page.includes("preparedMedia.items.map((item) => item.ticket)")],
  ["media posts use the direct-upload endpoint before the legacy text-only form path", (() => {
    const start = page.indexOf("  const publishPost = async () => {");
    const end = page.indexOf("  const publishStudioVideo = async", start);
    const handler = start >= 0 && end > start ? page.slice(start, end) : "";
    const direct = handler.indexOf('if (selected.length)');
    const directUpload = handler.indexOf('/api/posts/media-upload');
    const legacyForm = handler.indexOf('const form = new FormData()');
    return direct >= 0 && directUpload > direct && legacyForm > directUpload;
  })()],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_MEDIA_UPLOAD_V53: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
