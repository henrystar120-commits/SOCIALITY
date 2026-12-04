import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('src/app/page.js');
const mediaUpload = read('src/app/api/posts/media-upload/route.js');
const postsRoute = read('src/app/api/posts/route.js');
const reelsRoute = read('src/app/api/reels/route.js');
const adminRoute = read('src/app/api/admin/video/route.js');
const videoLibrary = read('src/lib/server/sociality-video.js');
const streamRoute = read('src/app/api/video/stream/[mediaId]/route.js');
const worker = read('scripts/sociality-video-worker.mjs');
const mapper = read('src/lib/client/sociality-api.js');
const mediaLibrary = read('src/lib/server/sociality-media.js');
const postMediaRoute = read('src/app/api/posts/media/[mediaId]/route.js');
const pkg = JSON.parse(read('package.json'));

const checks = [
  ['New photo uploads are resized to a 1600px maximum and encoded as WebP', page.includes('const maxDimension = 1600') && page.includes('image/webp", 0.82')],
  ['Image optimization keeps the original when browser conversion fails or is larger', page.includes('return file;') && page.includes('bitmap?.close?.()')],
  ['Image processing is sequential to avoid concurrent bitmap memory spikes', page.includes('for (const item of selected) uploadFiles.push(await optimizeSocialityImageUpload(item.file))')],
  ['Feed video sources are attached lazily and use preload none', page.includes('preload="none"') && page.includes('video.src = src') && page.includes('observer?.observe(stage)')],
  ['Only one feed video is allowed to autoplay at once', page.includes('activeSocialityFeedVideo && activeSocialityFeedVideo !== video')],
  ['Failed compatible MP4 playback falls back to the original uploaded video', page.includes('fallbackSrc = ""') && page.includes('fallbackAttemptedRef.current') && page.includes('fallbackSrc={firstMedia?.originalUrl')],
  ['Feed resumes visible video after the browser tab becomes visible', page.includes('const onVisibilityChange') && page.includes('visibleRatio >= 0.62')],
  ['Feed polls server only while a new video is queued or processing', page.includes('hasPendingFeedVideo') && page.includes('setInterval(() => { void refreshOptimizedMedia(); }, 10000)')],
  ['Direct publication route queues standard video jobs in the same DB transaction', mediaUpload.includes("if (ticket.mediaType === \"video\")") && mediaUpload.includes("'standard','queued','queued'") && mediaUpload.includes("processing_status='queued'" )],
  ['Direct publication response includes current processing status and compatible URL', mediaUpload.includes("'processing_status',COALESCE(m.processing_status") && mediaUpload.includes("'compatible_url'")],
  ['Legacy multipart publication route also queues standard video jobs', postsRoute.includes("if (entry.item.type === \"video\")") && postsRoute.includes("'standard','queued','queued'")],
  ['Main feed uses the completed lightweight MP4 derivative when available', postsRoute.includes("'?file=compatibility%2Fplayback.mp4'") && postsRoute.includes("vj.status='completed'")],
  ['Reels keep their previous completed derivative while a new job is pending', reelsRoute.includes("vj.status='completed' AND vj.manifest_key IS NOT NULL") && reelsRoute.includes("COALESCE(m.processing_status,'not_requested')")],
  ['Video stream authorization also selects the last completed derivative during re-encoding', videoLibrary.includes("x.status='completed' AND x.manifest_key IS NOT NULL")],
  ['Unprocessed older videos can be queued in safe batches of ten', adminRoute.includes("action === 'enqueue_pending'") && adminRoute.includes('LIMIT 10 FOR UPDATE OF m SKIP LOCKED')],
  ['Completed videos can be re-encoded in standard lightweight mode', adminRoute.includes("action === 'reprocess'") && adminRoute.includes("'standard','queued','queued'")],
  ['Admin UI exposes a batch action for older videos', page.includes('Optimiser 10 anciennes vidéos') && page.includes('enqueue_pending')],
  ['Admin UI exposes per-video adaptive HD re-encoding', page.includes('Ré-encoder en HD adaptative') && page.includes('runAdminVideoAction("reprocess"')],
  ['Standard HLS renditions reach Full HD 1080p when the source permits; Premium may reach 1440p', worker.includes('Math.min(1080, maxOutputHeight)') && worker.includes('Math.min(1440, maxOutputHeight)') && worker.includes('[360, 480, 720, 1080]')],
  ['Standard video encoding skips costly denoise/sharpen filters', worker.includes("const clean = mode === 'premium'") && worker.includes("mode === 'premium' ? 'lanczos' : 'fast_bilinear'")],
  ['Progressive MP4 preserves up to 1080p Full HD for all accounts', worker.includes('const maxDimension = 1920') && worker.includes('Cap the longest edge') && worker.includes("const crf = premium ? '21' : '22'")],
  ['Progressive MP4 redirects to Neon signed storage while HLS segments remain streamed', streamRoute.includes('createPresignedMediaDownload') && streamRoute.includes('status: 302') && streamRoute.includes('getMediaObjectStream')],
  ['Client mapper prefers compatible MP4 URLs for ordinary feed playback', mapper.includes('row.media_items[0]?.compatible_url')],
  ['Presigned original media downloads use short private browser caching with cookie variance', mediaLibrary.includes('ResponseCacheControl') && postMediaRoute.includes('private, max-age=300') && postMediaRoute.includes('Vary')],
  ['V58 quality check is wired into prebuild and project checks', pkg.scripts.prebuild.includes('check-sociality-media-performance-v58.mjs') && pkg.scripts['check:sociality'].includes('check-sociality-media-performance-v58.mjs')],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'OK' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_MEDIA_PERFORMANCE_V58: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
