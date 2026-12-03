import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const { Pool } = pg;
const workerId = process.env.SOCIALITY_EXPORT_WORKER_ID || `export-${randomUUID()}`;
const pollMs = Math.max(1000, Math.min(30000, Number(process.env.SOCIALITY_EXPORT_POLL_MS) || 4000));
const maxSourceBytes = Math.max(5 * 1024 * 1024, Number(process.env.SOCIALITY_EXPORT_MAX_SOURCE_BYTES) || 100 * 1024 * 1024);
const ffmpegPath = process.env.FFMPEG_PATH || 'ffmpeg';
const ffprobePath = process.env.FFPROBE_PATH || 'ffprobe';
const required = ['DATABASE_URL', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_ENDPOINT_URL_S3'];
const missing = required.filter((key) => !String(process.env[key] || '').trim());
if (missing.length) throw new Error(`Configuration manquante pour le worker d'export : ${missing.join(', ')}`);

const endpoint = new URL(process.env.AWS_ENDPOINT_URL_S3);
if (endpoint.protocol !== 'https:') throw new Error('AWS_ENDPOINT_URL_S3 doit utiliser HTTPS.');
const region = String(process.env.AWS_REGION || endpoint.hostname.match(/\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech$/i)?.[1] || 'us-east-1').replace(/^aws-/, '');
const bucket = process.env.NEON_STORAGE_BUCKET || 'uploads';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
const s3 = new S3Client({ region, endpoint: endpoint.origin, forcePathStyle: true,
  credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY }, maxAttempts: 3 });
let stopping = false;
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });

function safeKey(value) {
  const key = String(value || '');
  if (!key || key.startsWith('/') || key.includes('\\') || key.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('Clé de stockage invalide.');
  return key;
}
function run(command, args, maxOutput = 1024 * 1024) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk.toString()).slice(-maxOutput); });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-maxOutput); });
    child.once('error', rejectRun);
    child.once('close', (code, signal) => code === 0 ? resolveRun({ stdout, stderr })
      : rejectRun(Object.assign(new Error(`${command} a échoué (${signal || code}) : ${stderr.slice(-1500)}`), { code: 'EXPORT_MEDIA_PROCESS_FAILED' })));
  });
}
async function heartbeat(jobId) {
  await pool.query(`UPDATE public.sociality_media_export_jobs SET heartbeat_at=NOW(),updated_at=NOW()
    WHERE id=$1 AND worker_id=$2 AND status='processing'`, [jobId, workerId]);
}
async function claimJob() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE public.sociality_media_export_jobs
      SET status=CASE WHEN attempt_count>=3 THEN 'failed' ELSE 'queued' END,
          worker_id=NULL,heartbeat_at=NULL,updated_at=NOW(),error_code='EXPORT_WORKER_HEARTBEAT_EXPIRED',
          error_message='Worker interrompu ; tâche remise en file.'
      WHERE status='processing' AND (heartbeat_at IS NULL OR heartbeat_at < NOW()-INTERVAL '4 minutes')`);
    const found = await client.query(`SELECT j.id,j.user_id,j.post_id,j.media_id,j.watermark,j.attempt_count,
        m.storage_key,m.mime_type,m.media_type,m.size_bytes,m.file_name,
        p.author_id,owner.username AS creator_username
      FROM public.sociality_media_export_jobs j
      JOIN public.sociality_post_media m ON m.id=j.media_id
      JOIN public.sociality_posts p ON p.id=j.post_id
      JOIN public.sociality_users owner ON owner.id=p.author_id
      WHERE j.status='queued' ORDER BY j.created_at ASC LIMIT 1 FOR UPDATE OF j SKIP LOCKED`);
    const job = found.rows[0];
    if (!job) { await client.query('COMMIT'); return null; }
    await client.query(`UPDATE public.sociality_media_export_jobs
      SET status='processing',worker_id=$2,attempt_count=attempt_count+1,heartbeat_at=NOW(),updated_at=NOW(),error_code=NULL,error_message=NULL
      WHERE id=$1`, [job.id, workerId]);
    await client.query('COMMIT');
    return job;
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}
async function downloadSource(key, destination) {
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: safeKey(key) }));
  if (!response.Body) throw new Error('Le stockage a retourné une source vide.');
  if (Number(response.ContentLength || 0) > maxSourceBytes) throw new Error('La vidéo dépasse la limite du worker.');
  await pipeline(response.Body, createWriteStream(destination));
  const info = await stat(destination);
  if (!info.size || info.size > maxSourceBytes) throw new Error('Fichier source vide ou trop volumineux.');
}
function escapeFilterPath(value) { return String(value).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'"); }
async function processJob(job) {
  const work = await mkdtemp(join(tmpdir(), 'sociality-export-'));
  const input = join(work, 'source.bin');
  const output = join(work, 'sociality-export.mp4');
  try {
    const expectedPrefix = `posts/${job.author_id}/${job.post_id}/`;
    if (!job.storage_key || !String(job.storage_key).startsWith(expectedPrefix)) throw new Error('La source n’appartient pas à la publication attendue.');
    if (!String(job.mime_type || '').toLowerCase().startsWith('video/') && !String(job.media_type || '').toLowerCase().includes('video')) throw new Error('Le média source n’est pas une vidéo.');
    await downloadSource(job.storage_key, input);
    const probed = await run(ffprobePath, ['-v','error','-show_entries','format=duration:stream=codec_type,width,height','-of','json',input]);
    const metadata = JSON.parse(probed.stdout);
    const video = (metadata.streams || []).find((stream) => stream.codec_type === 'video');
    const duration = Number(metadata.format?.duration || 0);
    if (!video || !Number(video.width) || !Number(video.height) || !Number.isFinite(duration) || duration <= 0 || duration > 900) throw new Error('La vidéo ne peut pas être exportée ou dépasse 15 minutes.');
    const args = ['-hide_banner','-loglevel','error','-y','-i',input,'-map','0:v:0','-map','0:a:0?'];
    if (job.watermark) {
      const label = `SOCIALITY · @${String(job.creator_username || 'creator').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 24)}`;
      const watermarkFile = join(work, 'watermark.txt');
      await writeFile(watermarkFile, label, 'utf8');
      const fontFile = process.env.SOCIALITY_WATERMARK_FONT ? `:fontfile=${escapeFilterPath(process.env.SOCIALITY_WATERMARK_FONT)}` : '';
      const filter = `drawtext=textfile=${escapeFilterPath(watermarkFile)}:reload=0${fontFile}:fontcolor=white@0.82:fontsize=h*0.035:box=1:boxcolor=black@0.38:boxborderw=12:x=w-tw-24:y=h-th-24`;
      args.push('-vf', filter);
    }
    args.push('-c:v','libx264','-preset',process.env.SOCIALITY_EXPORT_PRESET || 'veryfast','-crf','22','-profile:v','high','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','160k','-movflags','+faststart','-metadata','comment=SOCIALITY authorized export','-max_muxing_queue_size','2048',output);
    await run(ffmpegPath, args, 2 * 1024 * 1024);
    const result = await stat(output);
    if (!result.size || result.size > 500 * 1024 * 1024) throw new Error('Taille de fichier exportée invalide.');
    const objectKey = safeKey(`exports/${job.user_id}/${job.post_id}/${job.id}.mp4`);
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: objectKey, Body: createReadStream(output), ContentLength: result.size,
      ContentType: 'video/mp4', ContentDisposition: 'attachment; filename=\"sociality-export.mp4\"', CacheControl: 'private, max-age=300', Metadata: { watermark: job.watermark ? 'true' : 'false', source: 'sociality-export-worker' } }));
    await pool.query(`UPDATE public.sociality_media_export_jobs
      SET status='completed',object_key=$2,size_bytes=$3,error_code=NULL,error_message=NULL,
          worker_id=NULL,heartbeat_at=NOW(),completed_at=NOW(),updated_at=NOW()
      WHERE id=$1 AND worker_id=$4 AND status='processing'`, [job.id, objectKey, result.size, workerId]);
    console.log(JSON.stringify({ event: 'media_export_completed', jobId: job.id, bytes: result.size, watermark: Boolean(job.watermark) }));
  } catch (error) {
    const code = String(error?.code || 'EXPORT_WORKER_FAILED').slice(0, 80);
    const message = String(error?.message || 'Échec de l’export').slice(0, 1000);
    const state = await pool.query(`SELECT attempt_count FROM public.sociality_media_export_jobs WHERE id=$1`, [job.id]);
    const retry = Number(state.rows[0]?.attempt_count || 0) < 3;
    await pool.query(`UPDATE public.sociality_media_export_jobs SET status=$2,worker_id=NULL,heartbeat_at=NULL,
      error_code=$3,error_message=$4,updated_at=NOW() WHERE id=$1`, [job.id, retry ? 'queued' : 'failed', code, message]);
    console.error(JSON.stringify({ event: 'media_export_failed', jobId: job.id, code, retry }));
  } finally { await rm(work, { recursive: true, force: true }).catch(() => {}); }
}

async function main() {
  await run(ffmpegPath, ['-version']);
  await run(ffprobePath, ['-version']);
  await pool.query('SELECT 1');
  console.log(JSON.stringify({ event: 'media_export_worker_started', workerId, bucket }));
  while (!stopping) {
    try {
      const job = await claimJob();
      if (job) {
        const timer = setInterval(() => { void heartbeat(job.id).catch((error) => console.warn('EXPORT_HEARTBEAT_FAILED', error?.message || 'unknown')); }, 15000);
        timer.unref?.();
        try { await processJob(job); } finally { clearInterval(timer); }
      } else await new Promise((resolve) => setTimeout(resolve, pollMs));
    } catch (error) {
      console.error('SOCIALITY_EXPORT_WORKER_LOOP_FAILED', String(error?.message || error).slice(0, 300));
      await new Promise((resolve) => setTimeout(resolve, Math.min(30000, pollMs * 2)));
    }
  }
  await s3.destroy();
  await pool.end();
  console.log(JSON.stringify({ event: 'media_export_worker_stopped', workerId }));
}
await main();
