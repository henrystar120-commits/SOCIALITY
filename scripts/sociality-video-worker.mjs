import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const { Pool } = pg;
const VERSION = 'SOCIALITY_VIDEO_WORKER_V59';
const workerId = process.env.SOCIALITY_VIDEO_WORKER_ID || `video-${randomUUID()}`;
const pollMs = Math.max(1000, Math.min(30000, Number(process.env.SOCIALITY_VIDEO_POLL_MS) || 4000));
const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobePath = process.env.FFPROBE_PATH || 'ffprobe';
const maxSourceBytes = Math.max(5 * 1024 * 1024, Number(process.env.SOCIALITY_VIDEO_MAX_SOURCE_BYTES) || 100 * 1024 * 1024);

const required = ['DATABASE_URL', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_ENDPOINT_URL_S3'];
const missing = required.filter((key) => !String(process.env[key] || '').trim());
if (missing.length) throw new Error(`Configuration manquante pour le worker vidéo : ${missing.join(', ')}`);

const endpoint = new URL(process.env.AWS_ENDPOINT_URL_S3);
if (endpoint.protocol !== 'https:') throw new Error('AWS_ENDPOINT_URL_S3 doit utiliser HTTPS.');
const region = String(process.env.AWS_REGION || endpoint.hostname.match(/\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech$/i)?.[1] || 'us-east-1').replace(/^aws-/, '');
const bucket = process.env.NEON_STORAGE_BUCKET || 'uploads';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
const s3 = new S3Client({
  region,
  endpoint: endpoint.origin,
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
  maxAttempts: 3,
});

let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });

function sleep(ms) { return new Promise((resolveSleep) => setTimeout(resolveSleep, ms)); }
function safeObjectKey(value) {
  const key = String(value || '');
  if (!key || key.startsWith('/') || key.includes('\\') || key.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Clé média invalide.');
  }
  return key;
}
function contentType(path) {
  if (path.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
  if (path.endsWith('.ts')) return 'video/mp2t';
  if (path.endsWith('.mp4')) return 'video/mp4';
  if (path.endsWith('.m4s')) return 'video/iso.segment';
  return 'application/octet-stream';
}
async function transcodeCompatibleMp4(input, outputPath, metadata, mode, job) {
  const premium = mode === 'premium';
  const maxDimension = 1920;
  const preset = premium ? 'faster' : 'veryfast';
  const crf = premium ? '21' : '22';
  const maxRate = premium ? '8000k' : '6000k';
  const audioRate = '128k';
  // Cap the longest edge, regardless of portrait or landscape orientation.
  const vf = `scale=w='if(gte(iw,ih),min(${maxDimension},iw),-2)':h='if(gte(iw,ih),-2,min(${maxDimension},ih))':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=fast_bilinear,format=yuv420p`;
  await updateJob(job, { stage: 'encoding_pc_compatibility', progress: 68, sourceMetadata: metadata });
  await run(ffmpegPath, [
    '-hide_banner','-loglevel','error','-y','-i',input,
    '-map','0:v:0','-map','0:a:0?', '-vf',vf,
    '-c:v','libx264','-preset',preset,'-crf',crf,'-maxrate',maxRate,'-bufsize',premium ? '10M' : '5M',
    '-profile:v','high','-level','4.2','-pix_fmt','yuv420p','-tag:v','avc1',
    '-c:a','aac','-b:a',audioRate,'-ac','2','-movflags','+faststart',
    '-max_muxing_queue_size','2048','-progress','pipe:1','-nostats',outputPath,
  ], { maxOutput: 64 * 1024 });
  const info = await stat(outputPath);
  if (!info.size) throw new Error('Le fichier MP4 compatible est vide.');
  return { sizeBytes: info.size, codec: 'h264/aac', container: 'mp4', maxDimension };
}
function run(command, args, { maxOutput = 2 * 1024 * 1024, onProgressLine } = {}) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      stdout = (stdout + text).slice(-maxOutput);
      for (const line of text.split(/\r?\n/)) onProgressLine?.(line);
    });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-maxOutput); });
    child.once('error', rejectRun);
    child.once('close', (code, signal) => {
      if (code === 0) resolveRun({ stdout, stderr });
      else rejectRun(Object.assign(new Error(`${command} a échoué (${signal || code}) : ${stderr.slice(-1800)}`), { code: 'VIDEO_PROCESS_FAILED' }));
    });
  });
}
async function ffprobe(input) {
  const { stdout } = await run(ffprobePath, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', input]);
  const data = JSON.parse(stdout);
  const video = (data.streams || []).find((stream) => stream.codec_type === 'video');
  if (!video || !Number(video.width) || !Number(video.height)) throw new Error('Aucune piste vidéo décodable.');
  const duration = Number(video.duration || data.format?.duration || 0);
  if (!Number.isFinite(duration) || duration <= 0 || duration > 900) throw new Error('Durée vidéo non valide ou supérieure à 15 minutes.');
  return {
    width: Number(video.width), height: Number(video.height),
    duration: Number(duration.toFixed(3)),
    frameRate: String(video.avg_frame_rate || video.r_frame_rate || '0/1'),
    bitrate: Number(video.bit_rate || data.format?.bit_rate || 0),
    videoCodec: String(video.codec_name || 'unknown'),
    audio: (data.streams || []).some((stream) => stream.codec_type === 'audio'),
    format: String(data.format?.format_name || ''),
    sizeBytes: Number(data.format?.size || 0),
  };
}
function frameRateValue(value) {
  const [numerator, denominator] = String(value).split('/').map(Number);
  const rate = denominator ? numerator / denominator : numerator;
  return Number.isFinite(rate) ? Math.max(1, Math.min(60, rate)) : 30;
}
function makeRenditions(metadata, mode, maxOutputHeight) {
  const sourceShortEdge = Math.min(metadata.width, metadata.height);
  // Standard accounts receive a real 1080p Full HD rendition when the source
  // contains enough pixels. Premium may retain up to 1440p. Never upscale.
  const premium = mode === 'premium';
  const cap = premium ? Math.min(1440, maxOutputHeight) : Math.min(1080, maxOutputHeight);
  const candidates = premium ? [360, 480, 720, 1080, 1440] : [360, 480, 720, 1080];
  const targets = candidates.filter((value) => value <= cap && value <= sourceShortEdge);
  if (!targets.length) targets.push(Math.max(1, Math.min(cap, sourceShortEdge)));
  return [...new Set(targets)].sort((a, b) => a - b).map((edge) => ({
    edge,
    label: `${edge}p`,
    bitrate: edge <= 360 ? 500000 : edge <= 480 ? 950000 : edge <= 720 ? 2400000 : edge <= 1080 ? 5000000 : 7500000,
    upscaled: false,
  }));
}
function enhancementFilter(mode, edge) {
  // Standard mode avoids expensive denoise/sharpen filters: it is a playback
  // compatibility encode, not a quality-restoration pass. Premium keeps them.
  const clean = mode === 'premium'
    ? 'hqdn3d=2.0:1.6:6:6,unsharp=7:7:0.55:5:5:0.0,eq=contrast=1.025:saturation=1.025'
    : '';
  const scale = `scale=w='if(gte(iw,ih),-2,${edge})':h='if(gte(iw,ih),${edge},-2)':force_divisible_by=2:flags=${mode === 'premium' ? 'lanczos' : 'fast_bilinear'}`;
  return `${clean ? `${clean},` : ''}${scale},format=yuv420p`;
}
async function getSettings(client) {
  const result = await client.query("SELECT settings FROM public.sociality_video_settings WHERE settings_key='engine' LIMIT 1");
  const settings = result.rows[0]?.settings || {};
  return {
    enabled: settings.enabled !== false,
    premiumEnabled: settings.premiumEnabled !== false,
    maxOutputHeight: [480, 720, 1080, 1440, 2160].includes(Number(settings.maxOutputHeight)) ? Number(settings.maxOutputHeight) : 2160,
    segmentSeconds: Math.max(4, Math.min(10, Number(settings.segmentSeconds) || 6)),
    maxAttempts: Math.max(1, Math.min(10, Number(settings.maxAttempts) || 3)),
  };
}
async function workerHeartbeat(status, currentJobId = null, details = {}) {
  await pool.query(
    `INSERT INTO public.sociality_video_workers(worker_id,status,current_job_id,version,last_seen_at,details)
     VALUES($1,$2,$3,'v59',NOW(),$4::jsonb)
     ON CONFLICT(worker_id) DO UPDATE SET status=EXCLUDED.status,current_job_id=EXCLUDED.current_job_id,
       last_seen_at=NOW(),details=EXCLUDED.details`,
    [workerId, status, currentJobId, JSON.stringify(details)],
  );
}
async function claimJob() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const recovered = await client.query(
      `WITH stale AS (
         UPDATE public.sociality_video_jobs
            SET status=CASE WHEN cancel_requested THEN 'cancelled' WHEN attempt_count>=max_attempts THEN 'failed' ELSE 'queued' END,
                stage=CASE WHEN cancel_requested THEN 'cancelled_after_worker_loss' WHEN attempt_count>=max_attempts THEN 'failed_after_worker_loss' ELSE 'requeued_after_worker_loss' END,
                progress=CASE WHEN cancel_requested OR attempt_count>=max_attempts THEN 0 ELSE progress END,
                worker_id=NULL,locked_at=NULL,heartbeat_at=NULL,updated_at=NOW(),
                error_code=CASE WHEN cancel_requested THEN 'VIDEO_CANCELLED_AFTER_WORKER_LOSS' ELSE 'VIDEO_WORKER_HEARTBEAT_EXPIRED' END,
                error_message=CASE WHEN cancel_requested THEN 'Le traitement a été annulé après la perte du worker.' ELSE 'Le worker précédent ne répondait pas ; le job a été récupéré automatiquement.' END
          WHERE status='processing'
            AND (heartbeat_at IS NULL OR heartbeat_at < NOW() - INTERVAL '4 minutes')
          RETURNING media_id,status
       )
       UPDATE public.sociality_post_media m
          SET processing_status=stale.status
         FROM stale WHERE m.id=stale.media_id`,
    );
    if (recovered.rowCount) console.warn(JSON.stringify({ event: 'video_jobs_recovered', count: recovered.rowCount }));
    const engineSettings = await getSettings(client);
    if (!engineSettings.enabled) {
      await client.query('COMMIT');
      return null;
    }
    const result = await client.query(
      `SELECT j.id,j.media_id,j.post_id,j.owner_id,j.mode,j.attempt_count,j.max_attempts,
              m.storage_key,m.mime_type,m.size_bytes,m.file_name
         FROM public.sociality_video_jobs j
         JOIN public.sociality_post_media m ON m.id=j.media_id
        WHERE j.status='queued' AND j.cancel_requested=FALSE
          AND (j.mode<>'premium' OR $1::boolean=TRUE)
        ORDER BY j.created_at ASC
        LIMIT 1
        FOR UPDATE OF j SKIP LOCKED`,
      [engineSettings.premiumEnabled],
    );
    const job = result.rows[0];
    if (!job) { await client.query('COMMIT'); return null; }
    await client.query(
      `UPDATE public.sociality_video_jobs
          SET status='processing',stage='downloading',progress=2,attempt_count=attempt_count+1,
              worker_id=$2,locked_at=NOW(),heartbeat_at=NOW(),started_at=COALESCE(started_at,NOW()),
              updated_at=NOW(),error_code=NULL,error_message=NULL
        WHERE id=$1`, [job.id, workerId],
    );
    await client.query("UPDATE public.sociality_post_media SET processing_status='processing' WHERE id=$1", [job.media_id]);
    await client.query('COMMIT');
    return job;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
async function updateJob(job, fields = {}) {
  await pool.query(
    `UPDATE public.sociality_video_jobs
        SET stage=$2,progress=$3,heartbeat_at=NOW(),updated_at=NOW(),
            source_metadata=CASE WHEN $4::jsonb='{}'::jsonb THEN source_metadata ELSE $4::jsonb END
      WHERE id=$1 AND worker_id=$5 AND status='processing'`,
    [job.id, fields.stage || 'processing', Math.max(0, Math.min(99, Number(fields.progress) || 0)), JSON.stringify(fields.sourceMetadata || {}), workerId],
  );
  await workerHeartbeat('processing', job.id, { stage: fields.stage || 'processing', progress: fields.progress || 0 });
}
async function isCancellationRequested(jobId) {
  const result = await pool.query("SELECT cancel_requested FROM public.sociality_video_jobs WHERE id=$1", [jobId]);
  // A missing job means its publication/media was deleted while this worker was running.
  return !result.rows[0] || Boolean(result.rows[0].cancel_requested);
}
async function deleteProcessedPrefix(prefix) {
  const value = String(prefix || '');
  const parts = value.split('/').filter(Boolean);
  if (!value.endsWith('/') || parts.length !== 5 || parts[0] !== 'processed' || parts.slice(1).some((part) => !/^[a-zA-Z0-9_-]{1,160}$/.test(part))) {
    throw new Error('Préfixe de sortie vidéo invalide.');
  }
  let continuationToken;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: value, MaxKeys: 1000, ...(continuationToken ? { ContinuationToken: continuationToken } : {}) }));
    const keys = (page.Contents || []).map((item) => String(item.Key || '')).filter((key) => key.startsWith(value));
    for (let offset = 0; offset < keys.length; offset += 10) {
      await Promise.all(keys.slice(offset, offset + 10).map((Key) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key }))));
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    if (page.IsTruncated && !continuationToken) throw new Error('Curseur de pagination du stockage absent.');
  } while (continuationToken);
}
async function markCancelled(job) {
  await pool.query(
    `UPDATE public.sociality_video_jobs SET status='cancelled',stage='cancelled',progress=0,
       worker_id=NULL,locked_at=NULL,updated_at=NOW() WHERE id=$1`, [job.id],
  );
  await pool.query("UPDATE public.sociality_post_media SET processing_status='cancelled' WHERE id=$1", [job.media_id]);
}
async function downloadOriginal(key, destination) {
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: safeObjectKey(key) }));
  if (!response.Body) throw new Error('Le stockage objet a renvoyé un fichier vide.');
  const length = Number(response.ContentLength || 0);
  if (length && length > maxSourceBytes) throw new Error('La source dépasse la limite configurée du worker vidéo.');
  await pipeline(response.Body, createWriteStreamCompat(destination));
  const info = await stat(destination);
  if (!info.size || info.size > maxSourceBytes) throw new Error('Fichier source vide ou trop volumineux après téléchargement.');
  return info.size;
}
function createWriteStreamCompat(path) {
  // Kept in a helper so the stream remains a normal writable on Node 22.
  return createWriteStream(path);
}
async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}
async function uploadDirectory(directory, prefix) {
  const files = await listFiles(directory);
  let totalBytes = 0;
  const uploaded = [];
  for (const path of files) {
    const relativePath = relative(directory, path).split(sep).join('/');
    const key = safeObjectKey(`${prefix}/${relativePath}`);
    const info = await stat(path);
    await s3.send(new PutObjectCommand({
      Bucket: bucket, Key: key, Body: createReadStream(path), ContentLength: info.size,
      ContentType: contentType(path), CacheControl: 'private, max-age=31536000, immutable',
    }));
    totalBytes += info.size;
    uploaded.push({ key, relativePath, sizeBytes: info.size });
  }
  return { totalBytes, uploaded };
}
async function transcodeRendition({ input, outputDir, rendition, metadata, mode, segmentSeconds, progressBase, progressSpan, job }) {
  const folder = join(outputDir, `rendition_${rendition.edge}p`);
  await mkdir(folder, { recursive: true });
  const playlist = join(folder, 'index.m3u8');
  const segmentPattern = join(folder, 'segment_%05d.ts');
  const fps = frameRateValue(metadata.frameRate);
  const gop = Math.max(24, Math.round(fps * segmentSeconds));
  const args = [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', enhancementFilter(mode, rendition.edge),
    '-c:v', 'libx264', '-preset', mode === 'premium' ? 'medium' : 'veryfast',
    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-b:v', String(rendition.bitrate),
    '-maxrate', String(Math.round(rendition.bitrate * 1.15)), '-bufsize', String(rendition.bitrate * 2),
    '-g', String(gop), '-keyint_min', String(gop), '-sc_threshold', '0',
    '-force_key_frames', `expr:gte(t,n_forced*${segmentSeconds})`,
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-hls_time', String(segmentSeconds), '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments',
    '-hls_segment_filename', segmentPattern, '-progress', 'pipe:1', '-nostats', playlist,
  ];
  let latestProgress = 0;
  await run(ffmpegPath, args, {
    maxOutput: 64 * 1024,
    onProgressLine: (line) => {
      if (!line.startsWith('out_time_ms=')) return;
      const timeMs = Number(line.slice('out_time_ms='.length));
      if (!Number.isFinite(timeMs) || metadata.duration <= 0) return;
      const ratio = Math.max(0, Math.min(0.98, timeMs / (metadata.duration * 1_000_000)));
      const progress = Math.floor(progressBase + ratio * progressSpan);
      if (progress - latestProgress >= 4) {
        latestProgress = progress;
        void updateJob(job, { stage: `encoding_${rendition.edge}p`, progress });
      }
    },
  });
  const playlistText = await readFile(playlist, 'utf8');
  const dimension = await run(ffprobePath, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=s=x:p=0', playlist]);
  const [width, height] = dimension.stdout.trim().split('x').map(Number);
  return { playlist: playlistText, width: width || metadata.width, height: height || metadata.height };
}
function masterPlaylist(variants) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
  for (const variant of variants) {
    const average = Math.max(250000, variant.bitrate);
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${Math.round(average * 1.2)},AVERAGE-BANDWIDTH=${average},RESOLUTION=${variant.width}x${variant.height}`);
    lines.push(`rendition_${variant.edge}p/index.m3u8`);
  }
  return `${lines.join('\n')}\n`;
}
async function processJob(job) {
  const workDir = await mkdtemp(join(tmpdir(), 'sociality-video-'));
  const input = join(workDir, 'source.bin');
  const outputDir = join(workDir, 'hls');
  let outputPrefix = '';
  try {
    await mkdir(outputDir, { recursive: true });
    await updateJob(job, { stage: 'downloading', progress: 3 });
    if (!job.storage_key || !String(job.storage_key).startsWith(`posts/${job.owner_id}/${job.post_id}/`)) {
      throw new Error('La source ne correspond pas au propriétaire et à la publication.');
    }
    const sourceSize = await downloadOriginal(job.storage_key, input);
    if (await isCancellationRequested(job.id)) return await markCancelled(job);

    await updateJob(job, { stage: 'analyzing', progress: 8 });
    const metadata = await ffprobe(input);
    metadata.sizeBytes = sourceSize;
    metadata.sourceResolution = `${metadata.width}x${metadata.height}`;
    const settings = await getSettings(pool);
    if (!settings.enabled || (job.mode === 'premium' && !settings.premiumEnabled)) {
      await pool.query(
        `UPDATE public.sociality_video_jobs SET status='queued',stage='paused_by_admin',progress=0,
           worker_id=NULL,locked_at=NULL,heartbeat_at=NOW(),updated_at=NOW()
         WHERE id=$1 AND worker_id=$2 AND status='processing'`, [job.id, workerId],
      );
      await pool.query("UPDATE public.sociality_post_media SET processing_status='queued' WHERE id=$1 AND active_video_job_id=$2", [job.media_id, job.id]);
      return;
    }
    const renditions = makeRenditions(metadata, job.mode, settings.maxOutputHeight);
    const variants = [];
    for (let index = 0; index < renditions.length; index += 1) {
      if (await isCancellationRequested(job.id)) return await markCancelled(job);
      const rendition = renditions[index];
      const base = 12 + Math.floor((index / renditions.length) * 55);
      const span = Math.max(1, Math.floor(55 / renditions.length));
      await updateJob(job, { stage: `encoding_${rendition.edge}p`, progress: base, sourceMetadata: metadata });
      const processed = await transcodeRendition({ input, outputDir, rendition, metadata, mode: job.mode, segmentSeconds: settings.segmentSeconds, progressBase: base, progressSpan: span, job });
      variants.push({ ...rendition, width: processed.width, height: processed.height });
    }
    if (await isCancellationRequested(job.id)) return await markCancelled(job);

    const prefix = `processed/${job.owner_id}/${job.post_id}/${job.media_id}/${job.id}`;
    outputPrefix = `${prefix}/`;
    const compatibilityDir = join(outputDir, 'compatibility');
    await mkdir(compatibilityDir, { recursive: true });
    const playbackPath = join(compatibilityDir, 'playback.mp4');
    const compatibility = await transcodeCompatibleMp4(input, playbackPath, metadata, job.mode, job);
    const playbackKey = `${prefix}/compatibility/playback.mp4`;
    const manifest = masterPlaylist(variants);
    await writeFile(join(outputDir, 'master.m3u8'), manifest, 'utf8');
    await updateJob(job, { stage: 'uploading_video_variants', progress: 74, sourceMetadata: metadata });
    const upload = await uploadDirectory(outputDir, prefix);
    // If the post was deleted during upload, do not leave orphaned derivatives behind.
    if (await isCancellationRequested(job.id)) {
      await deleteProcessedPrefix(outputPrefix);
      await markCancelled(job);
      return;
    }
    const manifestKey = `${prefix}/master.m3u8`;
    const commitClient = await pool.connect();
    try {
      await commitClient.query('BEGIN');
      await commitClient.query('DELETE FROM public.sociality_video_variants WHERE job_id=$1', [job.id]);
      for (const variant of variants) {
        const objectKey = `${prefix}/rendition_${variant.edge}p/index.m3u8`;
        const uploadedPlaylist = upload.uploaded.find((item) => item.key === objectKey);
        await commitClient.query(
          `INSERT INTO public.sociality_video_variants(job_id,media_id,variant_key,label,width,height,bitrate,object_key,mime_type,size_bytes,metadata)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,'application/vnd.apple.mpegurl',$9,$10::jsonb)`,
          [job.id, job.media_id, `${variant.edge}p`, variant.label, variant.width, variant.height, variant.bitrate, objectKey, uploadedPlaylist?.sizeBytes || 0,
            JSON.stringify({ upscaled: variant.upscaled, upscaleMethod: variant.upscaled ? 'lanczos-resampling' : null })],
        );
      }
      const outputMetadata = {
        mode: job.mode,
        container: 'HLS + progressive MP4',
        manifestKey,
        playbackKey,
        compatibility,
        source: metadata,
        variants: variants.map(({ edge, label, width, height, bitrate, upscaled }) => ({ edge, label, width, height, bitrate, upscaled })),
        outputBytes: upload.totalBytes,
        originalPreserved: true,
        enhancementEngine: 'FFmpeg spatial filters (not a neural AI model)',
        completedAt: new Date().toISOString(),
      };
      await commitClient.query(
        `UPDATE public.sociality_video_jobs SET status='completed',stage='completed',progress=100,
          manifest_key=$2,source_metadata=$3::jsonb,output_metadata=$4::jsonb,
          completed_at=NOW(),updated_at=NOW(),worker_id=NULL,locked_at=NULL,heartbeat_at=NOW()
         WHERE id=$1`, [job.id, manifestKey, JSON.stringify(metadata), JSON.stringify(outputMetadata)],
      );
      await commitClient.query("UPDATE public.sociality_post_media SET processing_status='ready',source_metadata=$2::jsonb,active_video_job_id=$3 WHERE id=$1", [job.media_id, JSON.stringify(metadata), job.id]);
      await commitClient.query('COMMIT');
    } catch (error) {
      await commitClient.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { commitClient.release(); }
    console.log(JSON.stringify({ event: 'video_job_completed', jobId: job.id, mediaId: job.media_id, variants: variants.length, playback: compatibility, outputBytes: upload.totalBytes }));
  } catch (error) {
    if (outputPrefix) {
      await deleteProcessedPrefix(outputPrefix).catch((cleanupError) => {
        console.error(JSON.stringify({ event: 'video_output_cleanup_failed', jobId: job.id, code: cleanupError?.code || 'UNKNOWN' }));
      });
    }
    const code = String(error?.code || 'VIDEO_WORKER_FAILED').slice(0, 80);
    const message = String(error?.message || 'Échec du traitement vidéo').slice(0, 1200);
    const state = await pool.query('SELECT attempt_count,max_attempts,cancel_requested FROM public.sociality_video_jobs WHERE id=$1', [job.id]);
    const row = state.rows[0];
    if (row?.cancel_requested) {
      await markCancelled(job);
    } else if (row && Number(row.attempt_count) < Number(row.max_attempts)) {
      await pool.query(
        `UPDATE public.sociality_video_jobs SET status='queued',stage='retry_wait',progress=0,
           error_code=$2,error_message=$3,worker_id=NULL,locked_at=NULL,heartbeat_at=NOW(),updated_at=NOW()
         WHERE id=$1`, [job.id, code, message],
      );
      await pool.query("UPDATE public.sociality_post_media SET processing_status='queued' WHERE id=$1", [job.media_id]);
    } else {
      await pool.query(
        `UPDATE public.sociality_video_jobs SET status='failed',stage='failed',progress=0,
           error_code=$2,error_message=$3,worker_id=NULL,locked_at=NULL,heartbeat_at=NOW(),updated_at=NOW()
         WHERE id=$1`, [job.id, code, message],
      );
      await pool.query("UPDATE public.sociality_post_media SET processing_status='failed' WHERE id=$1", [job.media_id]);
    }
    console.error(JSON.stringify({ event: 'video_job_failed', jobId: job.id, code, message }));
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  console.log(`${VERSION} started`, { workerId, ffmpegPath, ffprobePath, bucket });
  // Verify the binaries before the worker begins claiming jobs.
  await run(ffmpegPath, ['-version'], { maxOutput: 4000 });
  await run(ffprobePath, ['-version'], { maxOutput: 4000 });
  await workerHeartbeat('idle', null, { version: 'v59', engine: VERSION });
  while (!stopping) {
    try {
      const job = await claimJob();
      if (job) {
        const heartbeatTimer = setInterval(() => {
          void pool.query(
            `UPDATE public.sociality_video_jobs SET heartbeat_at=NOW(),updated_at=NOW()
              WHERE id=$1 AND worker_id=$2 AND status='processing'`,
            [job.id, workerId],
          ).catch((error) => console.warn('VIDEO_HEARTBEAT_WRITE_FAILED', String(error?.message || error)));
          void workerHeartbeat('processing', job.id, { stage: 'worker_heartbeat' }).catch((error) => console.warn('VIDEO_WORKER_HEARTBEAT_FAILED', String(error?.message || error)));
        }, 15000);
        heartbeatTimer.unref?.();
        try { await processJob(job); }
        finally { clearInterval(heartbeatTimer); }
        await workerHeartbeat('idle');
      } else {
        await workerHeartbeat('idle');
        await sleep(pollMs);
      }
    } catch (error) {
      console.error('SOCIALITY_VIDEO_WORKER_LOOP_ERROR', String(error?.message || error));
      await workerHeartbeat('error', null, { message: String(error?.message || error).slice(0, 240) }).catch(() => {});
      await sleep(Math.min(30000, pollMs * 2));
    }
  }
  await workerHeartbeat('stopping');
  await s3.destroy();
  await pool.end();
  console.log(`${VERSION} stopped`, { workerId });
}

await main();
