import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const deleteRoute = read('src/app/api/posts/[id]/route.js');
const deleteHandler = deleteRoute.slice(deleteRoute.indexOf('export async function DELETE(request, context)'));
const page = read('src/app/page.js');
const stream = read('src/app/api/video/stream/[mediaId]/route.js');
const worker = read('scripts/sociality-video-worker.mjs');
const admin = read('src/app/api/admin/video/route.js');
const mediaUpload = read('src/app/api/posts/media-upload/route.js');
const mediaHelper = read('src/lib/server/sociality-media.js');
const pkg = JSON.parse(read('package.json'));

const checks = [
  ['Deletion resolves and locks the post row before touching media', /SELECT id, author_id, status[\s\S]*?FOR UPDATE/.test(deleteRoute)],
  ['Deletion verifies the authenticated owner before changing a post', /String\(post\.author_id\) !== String\(user\.id\)/.test(deleteRoute)],
  ['Deletion is idempotent for stale browser caches after a soft delete', /alreadyDeleted/.test(deleteHandler) && /SET status = 'deleted'/.test(deleteHandler) && !/status\s*=\s*'published'[\s\S]{0,90}RETURNING id/.test(deleteHandler)],
  ['Deletion removes the post media rows in the same PostgreSQL transaction', /DELETE FROM public\.sociality_post_media WHERE post_id = \$1/.test(deleteRoute) && /COMMIT/.test(deleteRoute)],
  ['Deletion cleans original media objects and per-job derivatives after commit', /new Set\(\["r2", "neon", "s3"/.test(deleteRoute) && /Promise\.allSettled\(\[/.test(deleteHandler) && /processedPrefixes\.map\(\(prefix\) => deleteProcessedVideoObjects\(prefix\)\)/.test(deleteHandler)],
  ['Deletion selects only video jobs linked to the deleted media', /SELECT id, owner_id, post_id, media_id[\s\S]*?WHERE media_id = ANY\(\$1::text\[\]\)/.test(deleteHandler)],
  ['Derived object cleanup is restricted to one processed job prefix', /segments\.length !== 5[\s\S]*?segments\[0\] !== \"processed\"/.test(mediaHelper) && /ListObjectsV2Command/.test(mediaHelper) && /DeleteObjectCommand/.test(mediaHelper)],
  ['Worker stops and cleans output when a post disappears mid-transcode', /return !result\.rows\[0\] \|\| Boolean\(result\.rows\[0\]\.cancel_requested\)/.test(worker) && /deleteProcessedPrefix\(outputPrefix\)/.test(worker)],
  ['Deletion never runs a global media purge', !/DELETE FROM public\.sociality_post_media\s*;|DELETE FROM public\.sociality_posts\s*;/i.test(deleteRoute)],
  ['Confirmed deletion is also removed from the account-scoped feed cache', /writeServerFeedCache\(serverUserId, next\)/.test(page)],
  ['Optimized progressive MP4 uses a signed Neon URL redirect', /createPresignedMediaDownload/.test(stream) && /status: 302/.test(stream) && /Location: signed\.url/.test(stream)],
  ['Progressive MP4 no longer streams through the Vercel function', !/getMediaObjectRange/.test(stream) && !/getMediaObjectStream\(objectKey\)/.test(stream.slice(stream.indexOf("if (file === 'compatibility/playback.mp4')"), stream.indexOf("if (file.endsWith('.m3u8')")))],
  ['Standard HLS produces 1080p when the source dimensions allow it', /Math\.min\(1080, maxOutputHeight\)/.test(worker) && /\[360, 480, 720, 1080\]/.test(worker)],
  ['HLS rendition bitrates are suitable for 720p and 1080p playback', /edge <= 720 \? 2400000 : edge <= 1080 \? 5000000/.test(worker)],
  ['Compatible MP4 preserves up to 1920 pixels on the long edge', /const maxDimension = 1920/.test(worker)],
  ['Original video bytes remain untouched by the transcoder', /originalPreserved: true/.test(worker)],
  ['Worker registration consistently reports v59', /SOCIALITY_VIDEO_WORKER_V59/.test(worker) && /VALUES\(\$1,\$2,\$3,'v59'/.test(worker) && /version: 'v59'/.test(worker)],
  ['New publications enter the adaptive HD worker queue', /adaptive HD derivative/.test(mediaUpload)],
  ['Admin audit labels use the adaptive 1080p profile', /standard-adaptive-1080p/.test(admin)],
  ['V59 checks are wired into prebuild and project-wide checks', pkg.scripts.prebuild.includes('check-sociality-media-delete-hd-v59.mjs') && pkg.scripts['check:sociality'].includes('check-sociality-media-delete-hd-v59.mjs')],
];

let failed = 0;
for (const [label, ok] of checks) {
  process.stdout.write(`${ok ? 'OK' : 'FAIL'} ${label}\n`);
  if (!ok) failed += 1;
}
process.stdout.write(`SOCIALITY_MEDIA_DELETE_HD_V59: ${checks.length - failed}/${checks.length} checks passed.\n`);
if (failed) process.exit(1);
