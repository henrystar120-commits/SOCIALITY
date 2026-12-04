import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import process from "node:process";

const read = (file) => readFile(resolve(process.cwd(), file), "utf8");
const checks = [];
const add = (label, ok) => checks.push([label, Boolean(ok)]);
const [pkgText, media, stream, mediaRead, betaV1, betaV49, v62, v63, v64, studio, health] = await Promise.all([
  read("package.json"),
  read("src/lib/server/sociality-media.js"),
  read("src/app/api/video/stream/[mediaId]/route.js"),
  read("src/app/api/posts/media/[mediaId]/route.js"),
  read("scripts/check-sociality-beta-v1.mjs"),
  read("scripts/check-sociality-beta-launch-v49.mjs"),
  read("scripts/check-sociality-feed-sync-v62.mjs"),
  read("scripts/check-sociality-storage-confirm-v63.mjs"),
  read("scripts/check-sociality-build-repair-v64.mjs"),
  read("src/app/video-studio-pro.jsx"),
  read("src/app/api/health/feed/route.js"),
]);
const pkg = JSON.parse(pkgText);
add("V1 publication gate remains in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-beta-v1.mjs"));
add("V49 launch gate remains in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-beta-launch-v49.mjs"));
add("V62 feed synchronization gate remains in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-feed-sync-v62.mjs"));
add("V63 upload-confirmation gate remains in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-storage-confirm-v63.mjs"));
add("V64 Studio/build gate remains in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-build-repair-v64.mjs"));
add("V65 media direct-stream gate is included in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-feed-sync-v65.mjs"));
add("Presigned GET helper exists", /export\s+async\s+function\s+createPresignedMediaDownload\b/.test(media));
add("Video read route authorizes viewer before building redirect", stream.indexOf("getVisibleVideo(client, request, mediaId)") < stream.indexOf("createPresignedMediaDownload({ key: objectKey"));
add("Progressive MP4 is checked in object storage before redirect", stream.includes("headMediaObject(objectKey)"));
add("Progressive MP4 redirects to the signed object URL", /status:\s*302/.test(stream) && stream.includes("Location: signed.url"));
add("Range requests remain validated before redirect", stream.indexOf("request.headers.get('range')") < stream.indexOf("createPresignedMediaDownload({ key: objectKey"));
add("Fallback streaming remains available when signing fails", stream.includes("getMediaObjectRange(objectKey, range)") && stream.includes("getMediaObjectStream(objectKey)"));
add("Original media route uses a signed redirect", mediaRead.includes("await createPresignedMediaDownload") && /status:\s*302/.test(mediaRead));
add("V1 gate still tests awaited Studio publication", betaV1.includes("await onPublish(exportFile"));
add("V49 gate tests direct MP4 redirect", betaV49.includes("Redirection vers le stockage objet pour éviter le proxy Vercel"));
add("V62 source checks retained", v62.includes("SOCIALITY V62 source checks"));
add("V63 storage retry checks retained", v63.includes("bounded retry/backoff"));
add("V64 build gate retained", v64.includes("SOCIALITY_BUILD_REPAIR_V64_CHECK"));
add("Studio still awaits real server publication", studio.includes("await onPublish(exportFile"));
add("Admin feed health endpoint remains present", health.includes("export async function GET"));

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_FEED_SYNC_V65: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
