import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

let cachedClient;
function config() {
  const required = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_ENDPOINT_URL_S3'];
  const missing = required.filter((key) => !String(process.env[key] || '').trim());
  if (missing.length) {
    const error = new Error(`Stockage média non configuré : ${missing.join(', ')}`);
    error.status = 503;
    throw error;
  }
  const endpoint = new URL(process.env.AWS_ENDPOINT_URL_S3);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    const error = new Error('AWS_ENDPOINT_URL_S3 doit être une URL HTTPS valide.');
    error.status = 500;
    throw error;
  }
  return {
    endpoint: endpoint.origin,
    region: String(process.env.AWS_REGION || 'us-east-2').replace(/^aws-/, ''),
    bucket: process.env.NEON_STORAGE_BUCKET || 'uploads',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  };
}
function clientFor(cfg) {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      maxAttempts: 2,
    });
  }
  return cachedClient;
}
export function cleanFileName(name = 'media') {
  return String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 120) || 'media';
}
export async function createUploadUrl(key, mimeType) {
  const cfg = config();
  const url = await getSignedUrl(clientFor(cfg), new PutObjectCommand({ Bucket: cfg.bucket, Key: key, ContentType: mimeType }), { expiresIn: 600 });
  return { url, method: 'PUT', headers: { 'Content-Type': mimeType }, expiresIn: 600 };
}
export async function getStoredObject(key) {
  const cfg = config();
  return clientFor(cfg).send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
}
export async function createDownloadUrl(key) {
  const cfg = config();
  return getSignedUrl(clientFor(cfg), new GetObjectCommand({ Bucket: cfg.bucket, Key: key }), { expiresIn: 300 });
}
export async function headStoredObject(key) {
  const cfg = config();
  return clientFor(cfg).send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: key }));
}
export async function readStoredObjectPrefix(key, length = 16) {
  const cfg = config();
  const response = await clientFor(cfg).send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key, Range: `bytes=0-${Math.max(1,Math.min(64,length))-1}` }));
  return new Uint8Array(await response.Body.transformToByteArray());
}
export function mediaSignatureMatches(bytes, mimeType) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const ascii = (start,end) => Buffer.from(data.subarray(start,end)).toString('ascii');
  if (mimeType === 'image/jpeg') return data.length >= 3 && data[0]===0xff && data[1]===0xd8 && data[2]===0xff;
  if (mimeType === 'image/png') return data.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i)=>data[i]===v);
  if (mimeType === 'image/webp') return data.length >= 12 && ascii(0,4)==='RIFF' && ascii(8,12)==='WEBP';
  if (mimeType === 'image/gif') return data.length >= 6 && ['GIF87a','GIF89a'].includes(ascii(0,6));
  if (mimeType === 'image/avif') return data.length >= 12 && ascii(4,8)==='ftyp' && ['avif','avis','mif1'].includes(ascii(8,12));
  if (['video/mp4','audio/mp4'].includes(mimeType)) return data.length >= 12 && ascii(4,8)==='ftyp';
  if (['video/webm','audio/webm'].includes(mimeType)) return data.length >= 4 && data[0]===0x1a && data[1]===0x45 && data[2]===0xdf && data[3]===0xa3;
  if (mimeType === 'audio/ogg') return data.length >= 4 && ascii(0,4)==='OggS';
  if (mimeType === 'audio/wav') return data.length >= 12 && ascii(0,4)==='RIFF' && ascii(8,12)==='WAVE';
  if (mimeType === 'audio/mpeg') return data.length >= 3 && (ascii(0,3)==='ID3' || (data[0]===0xff && (data[1]&0xe0)===0xe0));
  return false;
}
export async function deleteStoredObject(key) {
  const cfg = config();
  return clientFor(cfg).send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
}
