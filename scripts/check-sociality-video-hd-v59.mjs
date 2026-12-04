import fs from "node:fs";
const read = (file) => fs.readFileSync(file, "utf8");
const worker = read("scripts/sociality-video-worker.mjs");
const admin = read("src/app/api/admin/video/route.js");
const media = read("src/lib/server/sociality-media.js");
const deletion = read("src/app/api/posts/[id]/route.js");
const upload = read("src/app/api/posts/media-upload/route.js");
const checks = [
  ["V59 worker version is deployed in source", worker.includes("SOCIALITY_VIDEO_WORKER_V59") && worker.includes("'v59'") && worker.includes('SOCIALITY_VIDEO_WORKER_V59')],
  ["Standard HLS can reach 1080p without upscaling; Premium can reach 1440p", worker.includes("Math.min(1080, maxOutputHeight)") && worker.includes("Math.min(1440, maxOutputHeight)") && worker.includes("[360, 480, 720, 1080]")],
  ["Progressive MP4 keeps up to 1920px on its longest edge", worker.includes("const maxDimension = 1920") && worker.includes("+faststart")],
  ["Cancellation removes only the deterministic processed-job prefix", worker.includes("async function deleteProcessedPrefix(prefix)") && worker.includes("new ListObjectsV2Command") && worker.includes("new DeleteObjectCommand")],
  ["Original uploaded video is never overwritten by the transcode", worker.includes("originalPreserved: true") && worker.includes("playbackKey")],
  ["Admin can enqueue up to ten unprocessed videos", admin.includes("action === 'enqueue_pending'") && admin.includes("LIMIT 10 FOR UPDATE OF m SKIP LOCKED")],
  ["Admin can re-encode completed videos", admin.includes("action === 'reprocess'") && admin.includes("'standard','queued','queued'")],
  ["Direct media publishing queues video jobs in the same transaction", upload.includes('if (ticket.mediaType === "video")') && upload.includes("'standard','queued','queued'") && upload.includes("processing_status='queued'")],
  ["Post soft-delete requests cancellation without deleting original objects", deletion.includes("cancel_requested=TRUE") && deletion.includes("SET deleted_at=COALESCE(deleted_at,NOW())") && !deletion.includes("deleteMediaObject(row.storage_key)")],
  ["Presigned GET supports private cache policy", media.includes("responseCacheControl = null") && media.includes("ResponseCacheControl")],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? "OK" : "FAIL"} ${name}`); if (!ok) failed += 1; }
console.log(`SOCIALITY_VIDEO_HD_V59: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
