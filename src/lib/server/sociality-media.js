import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * SOCIALITY media storage adapter for Vercel Node.js + Neon Object Storage.
 * Neon PostgreSQL stores media metadata and ownership; Neon Object Storage
 * stores the file bytes through its S3-compatible API.
 *
 * Compatibility note:
 * The current V35 database constraints accept storage_provider values
 * "r2" and "legacy_bytea". Until those constraints are migrated separately,
 * new S3-backed objects retain the historical "r2" marker in PostgreSQL.
 * The actual storage endpoint and credentials are Neon (AWS_* variables),
 * not Cloudflare R2. Do not use the marker as a provider URL/config source.
 */
export class MediaStorageError extends Error {
  constructor(message, code = "MEDIA_STORAGE_ERROR", status = 503) {
    super(message);
    this.name = "MediaStorageError";
    this.code = code;
    this.status = status;
  }
}

const REQUIRED_ENV_NAMES = [
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_ENDPOINT_URL_S3",
];
const DATABASE_OBJECT_STORAGE_MARKER = "r2";

function envValue(name) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function inferRegionFromEndpoint(endpoint) {
  const match = endpoint.hostname.match(/\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech$/i);
  return match?.[1] || "us-east-1";
}

function normalizeRegion(value) {
  const region = String(value || "").trim();
  // Some Neon project summaries display aws-us-east-2, while the S3
  // SigV4 region value is us-east-2.
  return region.replace(/^aws-/, "");
}

function readNeonConfig() {
  const accessKeyId = envValue("AWS_ACCESS_KEY_ID");
  const secretAccessKey = envValue("AWS_SECRET_ACCESS_KEY");
  const endpointValue = envValue("AWS_ENDPOINT_URL_S3");
  const bucket = envValue("NEON_STORAGE_BUCKET") || "uploads";
  const missing = REQUIRED_ENV_NAMES.filter((name) => !envValue(name));

  if (missing.length) return { configured: false, missing };

  let endpoint;
  try {
    endpoint = new URL(endpointValue);
  } catch {
    throw new MediaStorageError(
      "AWS_ENDPOINT_URL_S3 n'est pas une URL valide.",
      "MEDIA_STORAGE_INVALID_CONFIG",
      500,
    );
  }

  if (
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.pathname && endpoint.pathname !== "/")
  ) {
    throw new MediaStorageError(
      "AWS_ENDPOINT_URL_S3 doit être une URL HTTPS de base, sans identifiants, chemin ni paramètres.",
      "MEDIA_STORAGE_INVALID_CONFIG",
      500,
    );
  }

  const region = normalizeRegion(envValue("AWS_REGION")) || inferRegionFromEndpoint(endpoint);
  return {
    configured: true,
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint: endpoint.origin,
    region,
  };
}

export function getMediaBucket() {
  try {
    const config = readNeonConfig();
    return config.configured ? config : null;
  } catch {
    return null;
  }
}

export function requireMediaBucket() {
  const config = readNeonConfig();
  if (!config.configured) {
    throw new MediaStorageError(
      `Neon Object Storage n'est pas configuré. Variables manquantes : ${config.missing.join(", ")}.`,
      "MEDIA_STORAGE_NOT_CONFIGURED",
      503,
    );
  }
  return config;
}

export function safeFileName(value = "media") {
  const base = String(value || "media").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return base.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/\.{2,}/g, ".").replace(/^[-.]+|[-.]+$/g, "").slice(0, 90) || "media";
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key, value, encoding) {
  return createHmac("sha256", key).update(value).digest(encoding);
}

function encodeKeyPath(key) {
  return String(key)
    .split("/")
    .map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");
}

function validateKey(key) {
  if (
    !key ||
    typeof key !== "string" ||
    key.startsWith("/") ||
    key.includes("\\") ||
    /(^|\/)\.\.(?:\/|$)/.test(key) ||
    key.length > 1024
  ) {
    throw new MediaStorageError("Clé de stockage invalide.", "MEDIA_STORAGE_INVALID_KEY", 400);
  }
}

function normalizeHeaderValue(value) {
  return String(value ?? "").trim().replace(/[\r\n\t ]+/g, " ");
}

function cleanMetadata(metadata = {}) {
  const output = {};
  for (const [rawKey, rawValue] of Object.entries(metadata || {})) {
    const key = String(rawKey)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50);
    if (!key) continue;
    const value = normalizeHeaderValue(rawValue).replace(/[^\x20-\x7e]/g, " ").slice(0, 200);
    output[`x-amz-meta-${key}`] = value;
  }
  return output;
}

function makeObjectUrl(config, key) {
  // Neon Object Storage requires path-style addressing: /{bucket}/{key}.
  const encodedKey = encodeKeyPath(key);
  return new URL(`${config.endpoint.replace(/\/$/, "")}/${encodeURIComponent(config.bucket)}/${encodedKey}`);
}

function signRequest({ config, method, url, payloadHash, headers, now }) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = config.region;
  const service = "s3";
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;

  headers.set("x-amz-date", amzDate);
  headers.set("x-amz-content-sha256", payloadHash);

  const canonicalHeadersMap = {
    host: url.host,
    ...Object.fromEntries(
      [...headers.entries()].map(([name, value]) => [name.toLowerCase(), normalizeHeaderValue(value)]),
    ),
  };
  const headerNames = Object.keys(canonicalHeadersMap).sort();
  const canonicalHeaders = headerNames.map((name) => `${name}:${canonicalHeadersMap[name]}\n`).join("");
  const signedHeaders = headerNames.join(";");
  const canonicalRequest = [
    method,
    url.pathname,
    url.search ? url.search.slice(1) : "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join("\n");

  const dateKey = hmac(`AWS4${config.secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, service);
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = hmac(signingKey, stringToSign, "hex");
  headers.set(
    "authorization",
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  );
}

async function requestNeon(method, key, options = {}) {
  validateKey(key);
  const config = requireMediaBucket();
  const url = makeObjectUrl(config, key);
  const body = options.body == null ? null : Buffer.from(options.body);
  const payloadHash = sha256(body || Buffer.alloc(0));
  const headers = new Headers();

  if (options.mimeType) headers.set("content-type", normalizeHeaderValue(options.mimeType));
  if (options.cacheControl) headers.set("cache-control", normalizeHeaderValue(options.cacheControl));
  if (options.range) headers.set("range", normalizeHeaderValue(options.range));
  for (const [name, value] of Object.entries(cleanMetadata(options.metadata))) {
    headers.set(name, value);
  }

  signRequest({ config, method, url, payloadHash, headers, now: new Date() });

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: method === "PUT" ? body : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new MediaStorageError(
      `Connexion à Neon Object Storage impossible (${error?.name || "réseau"}).`,
      "MEDIA_STORAGE_NETWORK_ERROR",
      503,
    );
  }

  if (response.status === 404 && options.allowNotFound) return null;
  if (!response.ok) {
    const code = response.status === 403
      ? "MEDIA_STORAGE_ACCESS_DENIED"
      : `MEDIA_STORAGE_HTTP_${response.status}`;
    throw new MediaStorageError(
      `Neon Object Storage a refusé l'opération ${method} (HTTP ${response.status}).`,
      code,
      response.status === 403 ? 503 : 502,
    );
  }
  return response;
}

const S3_CLIENT_CACHE_KEY = "__SOCIALITY_NEON_S3_CLIENT__";
const VIDEO_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
const VIDEO_UPLOAD_MIME_TYPES = new Set(["video/mp4", "video/webm"]);
const MEDIA_TICKET_MAX_LIFETIME_SECONDS = 20 * 60;

function getS3Client(config) {
  const fingerprint = `${config.endpoint}|${config.region}|${config.bucket}|${config.accessKeyId}`;
  const cached = globalThis[S3_CLIENT_CACHE_KEY];
  if (cached?.fingerprint === fingerprint && cached.client) return cached.client;

  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    maxAttempts: 2,
  });
  globalThis[S3_CLIENT_CACHE_KEY] = { fingerprint, client };
  return client;
}

function normalizePresignLifetime(value, fallback = 900) {
  const requested = Number(value);
  if (!Number.isFinite(requested)) return fallback;
  return Math.max(30, Math.min(3600, Math.floor(requested)));
}

/** Create a short-lived browser PUT URL for an object in the private Neon bucket. */
export async function createPresignedMediaUpload({ key, mimeType, expiresIn = 900 } = {}) {
  validateKey(key);
  const config = requireMediaBucket();
  const normalizedMime = String(mimeType || "").split(";", 1)[0].trim().toLowerCase();
  if (!normalizedMime || /[\r\n]/.test(normalizedMime)) {
    throw new MediaStorageError("Type MIME invalide pour le téléversement.", "MEDIA_STORAGE_INVALID_MIME", 400);
  }
  const lifetime = normalizePresignLifetime(expiresIn);
  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: normalizedMime,
  });
  const url = await getSignedUrl(getS3Client(config), command, { expiresIn: lifetime });
  return {
    url,
    method: "PUT",
    headers: { "Content-Type": normalizedMime },
    expiresIn: lifetime,
  };
}

/** Create a short-lived browser GET URL; callers must authorize access first. */
export async function createPresignedMediaDownload({ key, expiresIn = 300, responseCacheControl = null } = {}) {
  validateKey(key);
  const config = requireMediaBucket();
  const lifetime = normalizePresignLifetime(expiresIn);
  const cacheControl = responseCacheControl == null ? "" : String(responseCacheControl).trim();
  if (/[\r\n]/.test(cacheControl)) {
    throw new MediaStorageError("En-tête de cache invalide pour le média.", "MEDIA_STORAGE_INVALID_CACHE_CONTROL", 400);
  }
  const command = new GetObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ...(cacheControl ? { ResponseCacheControl: cacheControl } : {}),
  });
  const url = await getSignedUrl(getS3Client(config), command, { expiresIn: lifetime });
  return { url, method: "GET", expiresIn: lifetime };
}

/** Read object metadata without downloading the object body. */
export async function headMediaObject(key) {
  if (!key) return null;
  const response = await requestNeon("HEAD", key, { allowNotFound: true });
  if (!response) return null;
  const rawSize = response.headers.get("content-length");
  const size = rawSize == null || rawSize === "" ? null : Number(rawSize);
  return {
    size: Number.isSafeInteger(size) && size >= 0 ? size : null,
    mimeType: response.headers.get("content-type") || null,
    etag: response.headers.get("etag")?.replace(/^"|"$/g, "") || null,
    lastModified: response.headers.get("last-modified") || null,
  };
}

/** Fetch only the first bytes needed to validate a media container signature. */
export async function getMediaObjectPrefix(key, byteCount = 16) {
  if (!key) return null;
  const length = Math.max(1, Math.min(64, Math.floor(Number(byteCount) || 16)));
  const response = await requestNeon("GET", key, { allowNotFound: true, range: `bytes=0-${length - 1}` });
  if (!response) return null;
  return new Uint8Array(await response.arrayBuffer()).subarray(0, length);
}

function getMediaTicketSigningKey() {
  // The dedicated secret is optional. The Neon S3 secret is a stable fallback
  // already required by the upload adapter, avoiding another deployment secret.
  const secret = envValue("SOCIALITY_MEDIA_TICKET_SECRET") || requireMediaBucket().secretAccessKey;
  if (!secret || secret.length < 16) {
    throw new MediaStorageError("Secret de signature des tickets média indisponible.", "MEDIA_TICKET_SECRET_MISSING", 503);
  }
  return createHash("sha256")
    .update("SOCIALITY_MEDIA_UPLOAD_TICKET_V1\0", "utf8")
    .update(secret, "utf8")
    .digest();
}

function mediaTicketSignature(encodedPayload) {
  return createHmac("sha256", getMediaTicketSigningKey()).update(encodedPayload, "utf8").digest();
}

function isTicketUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/** Sign the upload metadata so a client cannot change ownership, key, or size. */
export function createMediaUploadTicket({ ownerId, postId, mediaId, finalKey, fileName, mimeType, sizeBytes, expiresAt } = {}) {
  const owner = String(ownerId || "");
  const post = String(postId || "");
  const media = String(mediaId || "");
  const key = String(finalKey || "");
  const mime = String(mimeType || "").split(";", 1)[0].trim().toLowerCase();
  const size = Number(sizeBytes);
  const expiry = new Date(expiresAt).getTime();
  const now = Date.now();

  if (!owner || owner.length > 160 || !isTicketUuid(post) || !isTicketUuid(media)) {
    throw new MediaStorageError("Identifiants du ticket vidéo invalides.", "MEDIA_TICKET_INVALID", 400);
  }
  validateKey(key);
  if (!key.startsWith(`posts/${owner}/${post}/`)) {
    throw new MediaStorageError("Le ticket ne correspond pas au chemin du propriétaire.", "MEDIA_TICKET_INVALID_KEY", 400);
  }
  if (!VIDEO_UPLOAD_MIME_TYPES.has(mime)) {
    throw new MediaStorageError("Format vidéo non autorisé pour ce ticket.", "MEDIA_TICKET_INVALID_MIME", 415);
  }
  if (!Number.isSafeInteger(size) || size < 16 || size > VIDEO_UPLOAD_MAX_BYTES) {
    throw new MediaStorageError("Taille vidéo invalide pour ce ticket.", "MEDIA_TICKET_INVALID_SIZE", 413);
  }
  if (!Number.isFinite(expiry) || expiry <= now || expiry > now + MEDIA_TICKET_MAX_LIFETIME_SECONDS * 1000) {
    throw new MediaStorageError("Expiration du ticket vidéo invalide.", "MEDIA_TICKET_INVALID_EXPIRY", 400);
  }

  const payload = {
    v: 1,
    ownerId: owner,
    postId: post,
    mediaId: media,
    finalKey: key,
    fileName: safeFileName(fileName || "sociality-video"),
    mimeType: mime,
    sizeBytes: size,
    iat: Math.floor(now / 1000),
    exp: Math.floor(expiry / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = mediaTicketSignature(encoded).toString("base64url");
  return `${encoded}.${signature}`;
}

/** Verify an upload ticket with constant-time signature comparison and expiry checks. */
export function verifyMediaUploadTicket(ticket) {
  if (typeof ticket !== "string" || ticket.length > 4096) return null;
  const parts = ticket.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;

  let suppliedSignature;
  let payload;
  try {
    suppliedSignature = Buffer.from(parts[1], "base64url");
    const expectedSignature = mediaTicketSignature(parts[0]);
    if (suppliedSignature.length !== expectedSignature.length || !timingSafeEqual(suppliedSignature, expectedSignature)) return null;
    payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payload || payload.v !== 1 || !Number.isSafeInteger(payload.exp) || payload.exp <= now) return null;
  if (!Number.isSafeInteger(payload.iat) || payload.iat > now + 60 || payload.exp - payload.iat > MEDIA_TICKET_MAX_LIFETIME_SECONDS) return null;
  if (typeof payload.ownerId !== "string" || !payload.ownerId || !isTicketUuid(payload.postId) || !isTicketUuid(payload.mediaId)) return null;
  if (typeof payload.finalKey !== "string" || !payload.finalKey.startsWith(`posts/${payload.ownerId}/${payload.postId}/`)) return null;
  try { validateKey(payload.finalKey); } catch { return null; }
  if (!VIDEO_UPLOAD_MIME_TYPES.has(payload.mimeType)) return null;
  if (!Number.isSafeInteger(payload.sizeBytes) || payload.sizeBytes < 16 || payload.sizeBytes > VIDEO_UPLOAD_MAX_BYTES) return null;
  if (typeof payload.fileName !== "string" || payload.fileName !== safeFileName(payload.fileName)) return null;

  return {
    ownerId: payload.ownerId,
    postId: payload.postId,
    mediaId: payload.mediaId,
    finalKey: payload.finalKey,
    fileName: payload.fileName,
    mimeType: payload.mimeType,
    sizeBytes: payload.sizeBytes,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
  };
}


const POST_IMAGE_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
const POST_VIDEO_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
const POST_IMAGE_UPLOAD_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const POST_VIDEO_UPLOAD_MIME_TYPES = new Set(["video/mp4", "video/webm"]);
const POST_MEDIA_TICKET_MAX_LIFETIME_SECONDS = 20 * 60;

/**
 * Create a short-lived, owner-bound ticket for a direct browser-to-Neon upload
 * used by normal photo/carousel/video posts. The binary never passes through a
 * Vercel Function request body (which has a much smaller payload ceiling).
 */
export function createPostMediaUploadTicket({ ownerId, postId, mediaId, finalKey, fileName, mimeType, sizeBytes, expiresAt } = {}) {
  const owner = String(ownerId || "");
  const post = String(postId || "");
  const media = String(mediaId || "");
  const key = String(finalKey || "");
  const mime = String(mimeType || "").split(";", 1)[0].trim().toLowerCase();
  const size = Number(sizeBytes);
  const expiry = new Date(expiresAt).getTime();
  const now = Date.now();
  const mediaType = POST_IMAGE_UPLOAD_MIME_TYPES.has(mime) ? "image" : POST_VIDEO_UPLOAD_MIME_TYPES.has(mime) ? "video" : "";
  const maximum = mediaType === "image" ? POST_IMAGE_UPLOAD_MAX_BYTES : POST_VIDEO_UPLOAD_MAX_BYTES;

  if (!owner || owner.length > 160 || !isTicketUuid(post) || !isTicketUuid(media)) {
    throw new MediaStorageError("Identifiants du média de publication invalides.", "POST_MEDIA_TICKET_INVALID", 400);
  }
  validateKey(key);
  if (!key.startsWith(`posts/${owner}/${post}/`)) {
    throw new MediaStorageError("Le ticket ne correspond pas au chemin du propriétaire.", "POST_MEDIA_TICKET_INVALID_KEY", 400);
  }
  if (!mediaType) {
    throw new MediaStorageError("Format non autorisé. Utilise JPG, PNG, WebP, MP4 ou WebM.", "POST_MEDIA_TICKET_INVALID_MIME", 415);
  }
  if (!Number.isSafeInteger(size) || size < 16 || size > maximum) {
    throw new MediaStorageError(mediaType === "image" ? "Une image ne peut pas dépasser 20 Mo." : "Une vidéo ne peut pas dépasser 50 Mo.", "POST_MEDIA_TICKET_INVALID_SIZE", 413);
  }
  if (!Number.isFinite(expiry) || expiry <= now || expiry > now + POST_MEDIA_TICKET_MAX_LIFETIME_SECONDS * 1000) {
    throw new MediaStorageError("Expiration du ticket média invalide.", "POST_MEDIA_TICKET_INVALID_EXPIRY", 400);
  }

  const payload = {
    v: 2,
    kind: "post-media",
    mediaType,
    ownerId: owner,
    postId: post,
    mediaId: media,
    finalKey: key,
    fileName: safeFileName(fileName || "sociality-media"),
    mimeType: mime,
    sizeBytes: size,
    iat: Math.floor(now / 1000),
    exp: Math.floor(expiry / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = mediaTicketSignature(encoded).toString("base64url");
  return `${encoded}.${signature}`;
}

/** Verify a normal post-media ticket before linking an uploaded object to a post. */
export function verifyPostMediaUploadTicket(ticket) {
  if (typeof ticket !== "string" || ticket.length > 4096) return null;
  const parts = ticket.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;

  let suppliedSignature;
  let payload;
  try {
    suppliedSignature = Buffer.from(parts[1], "base64url");
    const expectedSignature = mediaTicketSignature(parts[0]);
    if (suppliedSignature.length !== expectedSignature.length || !timingSafeEqual(suppliedSignature, expectedSignature)) return null;
    payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payload || payload.v !== 2 || payload.kind !== "post-media" || !Number.isSafeInteger(payload.exp) || payload.exp <= now) return null;
  if (!Number.isSafeInteger(payload.iat) || payload.iat > now + 60 || payload.exp - payload.iat > POST_MEDIA_TICKET_MAX_LIFETIME_SECONDS) return null;
  if (typeof payload.ownerId !== "string" || !payload.ownerId || !isTicketUuid(payload.postId) || !isTicketUuid(payload.mediaId)) return null;
  if (typeof payload.finalKey !== "string" || !payload.finalKey.startsWith(`posts/${payload.ownerId}/${payload.postId}/`)) return null;
  try { validateKey(payload.finalKey); } catch { return null; }
  const image = POST_IMAGE_UPLOAD_MIME_TYPES.has(payload.mimeType);
  const video = POST_VIDEO_UPLOAD_MIME_TYPES.has(payload.mimeType);
  if (!image && !video) return null;
  if (payload.mediaType !== (image ? "image" : "video")) return null;
  const maximum = image ? POST_IMAGE_UPLOAD_MAX_BYTES : POST_VIDEO_UPLOAD_MAX_BYTES;
  if (!Number.isSafeInteger(payload.sizeBytes) || payload.sizeBytes < 16 || payload.sizeBytes > maximum) return null;
  if (typeof payload.fileName !== "string" || payload.fileName !== safeFileName(payload.fileName)) return null;

  return {
    ownerId: payload.ownerId,
    postId: payload.postId,
    mediaId: payload.mediaId,
    finalKey: payload.finalKey,
    fileName: payload.fileName,
    mimeType: payload.mimeType,
    mediaType: payload.mediaType,
    sizeBytes: payload.sizeBytes,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
  };
}

export async function putMediaObject({ key, bytes, mimeType, metadata = {} }) {
  if (!mimeType || typeof mimeType !== "string") {
    throw new MediaStorageError("Type MIME du média manquant.", "MEDIA_STORAGE_INVALID_MIME", 400);
  }
  const body = Buffer.from(bytes || []);
  if (!body.byteLength) {
    throw new MediaStorageError("Le fichier média est vide.", "MEDIA_STORAGE_EMPTY_FILE", 400);
  }

  const response = await requestNeon("PUT", key, {
    body,
    mimeType,
    cacheControl: "private, no-store, max-age=0",
    metadata,
  });
  const etag = response.headers.get("etag")?.replace(/^"|"$/g, "") || null;

  // Keep the current database marker until the V35 CHECK constraints are
  // explicitly migrated. The object itself is stored in Neon, not in R2.
  return { storageProvider: DATABASE_OBJECT_STORAGE_MARKER, storageKey: key, etag };
}

export async function getMediaObject(key) {
  if (!key) return null;
  const response = await requestNeon("GET", key, { allowNotFound: true });
  if (!response) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    bytes,
    etag: response.headers.get("etag")?.replace(/^"|"$/g, "") || null,
    size: Number(response.headers.get("content-length")) || bytes.byteLength,
  };
}

/** Stream a complete media object without buffering it in application memory. */
export async function getMediaObjectStream(key) {
  if (!key) return null;
  const response = await requestNeon("GET", key, { allowNotFound: true });
  if (!response) return null;
  return {
    body: response.body,
    status: response.status,
    contentRange: response.headers.get("content-range") || null,
    contentLength: Number(response.headers.get("content-length")) || null,
    acceptRanges: response.headers.get("accept-ranges") || "bytes",
    etag: response.headers.get("etag")?.replace(/^"|"$/g, "") || null,
  };
}

/** Read an object using an HTTP byte range for efficient progressive video playback. */
export async function getMediaObjectRange(key, range) {
  if (!key || typeof range !== "string" || !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return null;
  const response = await requestNeon("GET", key, { allowNotFound: true, range });
  if (!response) return null;
  return {
    body: response.body,
    status: response.status,
    contentRange: response.headers.get("content-range") || null,
    contentLength: Number(response.headers.get("content-length")) || null,
    acceptRanges: response.headers.get("accept-ranges") || "bytes",
    etag: response.headers.get("etag")?.replace(/^"|"$/g, "") || null,
  };
}

export async function deleteMediaObject(key) {
  if (!key) return;
  // DELETE is deliberately idempotent: a retry after a lost response must
  // treat an already-removed Neon object as a successful cleanup.
  await requestNeon("DELETE", key, { allowNotFound: true });
}

/**
 * Delete only the derivative objects for one video-processing job.
 *
 * Object key layout: processed/{ownerId}/{postId}/{mediaId}/{jobId}/...
 * The exact five-segment prefix is required so callers cannot accidentally
 * pass a user's folder, a whole bucket, or the original-media namespace.
 * Original uploads are deliberately never touched by this helper.
 */
export async function deleteProcessedVideoObjects(prefix) {
  const value = String(prefix || "");
  const segments = value.split("/").filter(Boolean);
  if (
    !value.endsWith("/") ||
    value.startsWith("/") ||
    value.includes("\\") ||
    segments.length !== 5 ||
    segments[0] !== "processed" ||
    segments.slice(1).some((part) => !/^[a-zA-Z0-9_-]{1,160}$/.test(part))
  ) {
    throw new MediaStorageError(
      "Préfixe de traitement vidéo invalide : seul le dossier d'un traitement précis peut être nettoyé.",
      "MEDIA_STORAGE_INVALID_PREFIX",
      400,
    );
  }

  const config = requireMediaBucket();
  const client = getS3Client(config);
  let continuationToken;
  let deleted = 0;

  try {
    do {
      const page = await client.send(new ListObjectsV2Command({
        Bucket: config.bucket,
        Prefix: value,
        MaxKeys: 1000,
        ...(continuationToken ? { ContinuationToken: continuationToken } : {}),
      }));

      const keys = (page.Contents || [])
        .map((item) => String(item.Key || ""))
        .filter((key) => key.startsWith(value) && key.length > value.length);

      for (let offset = 0; offset < keys.length; offset += 10) {
        const batch = keys.slice(offset, offset + 10);
        const results = await Promise.allSettled(batch.map((Key) => client.send(
          new DeleteObjectCommand({ Bucket: config.bucket, Key }),
        )));
        const failed = results.find((result) => result.status === "rejected");
        if (failed) throw failed.reason;
        deleted += batch.length;
      }

      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      if (page.IsTruncated && !continuationToken) {
        throw new MediaStorageError(
          "Pagination du stockage interrompue pendant le nettoyage vidéo.",
          "MEDIA_STORAGE_LIST_CURSOR_MISSING",
          502,
        );
      }
    } while (continuationToken);
  } catch (error) {
    if (error instanceof MediaStorageError) throw error;
    throw new MediaStorageError(
      "Impossible de supprimer les variantes vidéo dans Neon Object Storage.",
      error?.name || error?.code || "MEDIA_STORAGE_DERIVATIVE_DELETE_FAILED",
      502,
    );
  }

  return { deleted, prefix: value };
}

export async function readMediaRow(row, legacyColumn = "media_data") {
  if (!row) return null;
  if (row.storage_provider === DATABASE_OBJECT_STORAGE_MARKER || row.storage_provider === "neon") {
    if (!row.storage_key) {
      throw new MediaStorageError("Référence de stockage absente pour ce média.", "MEDIA_STORAGE_REFERENCE_MISSING", 500);
    }
    const stored = await getMediaObject(row.storage_key);
    if (!stored) return null;
    if (Number(row.size_bytes) > 0 && stored.bytes.byteLength !== Number(row.size_bytes)) {
      throw new MediaStorageError("La taille du média dans Neon ne correspond pas aux métadonnées PostgreSQL.", "MEDIA_STORAGE_SIZE_MISMATCH", 502);
    }
    return stored.bytes;
  }

  const legacy = row[legacyColumn];
  if (legacy instanceof Uint8Array || Buffer.isBuffer(legacy)) {
    const bytes = new Uint8Array(legacy);
    if (Number(row.size_bytes) > 0 && bytes.byteLength !== Number(row.size_bytes)) return null;
    return bytes;
  }
  return null;
}

export async function probeMediaBucket() {
  const config = getMediaBucket();
  if (!config) {
    let missing = [];
    try {
      missing = readNeonConfig().missing || [];
    } catch {
      missing = ["AWS_ENDPOINT_URL_S3"];
    }
    return {
      configured: false,
      writable: false,
      readable: false,
      deletable: false,
      missing,
      reason: `Variables Neon Object Storage manquantes : ${missing.join(", ")}`,
    };
  }

  const key = `__health/${randomUUID()}.txt`;
  const payload = Buffer.from("sociality-neon-media-health-check", "utf8");
  let uploaded = false;
  try {
    await putMediaObject({
      key,
      bytes: payload,
      mimeType: "text/plain",
      metadata: { purpose: "health-check" },
    });
    uploaded = true;
    const object = await getMediaObject(key);
    const readable = Boolean(
      object &&
      object.bytes.length === payload.length &&
      object.bytes.every((value, index) => value === payload[index]),
    );
    await deleteMediaObject(key);
    return { configured: true, writable: true, readable, deletable: true, ready: readable };
  } catch (error) {
    if (uploaded) await deleteMediaObject(key).catch(() => {});
    return {
      configured: true,
      writable: false,
      readable: false,
      deletable: false,
      ready: false,
      reason: error?.message || "Échec du test Neon Object Storage",
      code: error?.code || "MEDIA_STORAGE_PROBE_FAILED",
    };
  }
}

export function mediaSignatureMatches(bytes, mimeType) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const ascii = (start, end) => Buffer.from(data.subarray(start, end)).toString("ascii");
  if (mimeType === "image/jpeg") return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (mimeType === "image/png") return data.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => data[i] === v);
  if (mimeType === "image/webp") return data.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  if (["video/mp4", "video/quicktime", "audio/mp4", "audio/m4a", "audio/x-m4a"].includes(mimeType)) return data.length >= 12 && ascii(4, 8) === "ftyp";
  if (mimeType === "video/webm" || mimeType === "audio/webm") return data.length >= 4 && data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3;
  if (mimeType === "audio/ogg") return data.length >= 4 && ascii(0, 4) === "OggS";
  if (mimeType === "audio/wav" || mimeType === "audio/x-wav") return data.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE";
  if (mimeType === "audio/mpeg") return data.length >= 3 && (ascii(0, 3) === "ID3" || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0));
  return false;
}


export async function waitForUploadedMediaObject({ key, sizeBytes, mimeType, attempts = 7 } = {}) {
  validateKey(key);
  const expectedSize = Number(sizeBytes);
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 16) {
    throw new MediaStorageError("Taille attendue invalide pour la vérification du média.", "MEDIA_STORAGE_EXPECTED_SIZE_INVALID", 400);
  }
  const totalAttempts = Math.max(1, Math.min(8, Math.floor(Number(attempts) || 7)));
  const delays = [350, 650, 1100, 1600, 2100, 2100, 2100];
  let lastHead = null;
  let lastError = null;
  let signatureWasNotReadable = false;

  for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
    try {
      lastHead = await headMediaObject(key);
      lastError = null;
      if (lastHead && lastHead.size === expectedSize) {
        const prefix = await getMediaObjectPrefix(key, 16);
        if (prefix && prefix.length >= 4) {
          if (!mediaSignatureMatches(prefix, mimeType)) {
            throw new MediaStorageError(
              "Le contenu reçu dans Neon ne correspond pas au format annoncé.",
              "MEDIA_STORAGE_SIGNATURE_MISMATCH",
              415,
            );
          }
          return { ...lastHead, signatureVerified: true };
        }
        signatureWasNotReadable = true;
      }
    } catch (error) {
      lastError = error;
      const code = String(error?.code || "");
      const retryable = /NETWORK|HTTP_(404|408|425|429|5\d\d)|OBJECT_NOT_VISIBLE/i.test(code);
      if (!retryable || code === "MEDIA_STORAGE_SIGNATURE_MISMATCH") throw error;
    }

    if (attempt < totalAttempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, delays[Math.min(attempt, delays.length - 1)]));
    }
  }

  if (lastError) throw lastError;
  if (lastHead && lastHead.size === expectedSize && signatureWasNotReadable) {
    throw new MediaStorageError(
      "Le fichier a été trouvé dans Neon, mais son contenu n'est pas encore lisible. Réessaie sans fermer la page.",
      "MEDIA_STORAGE_OBJECT_READ_UNAVAILABLE",
      502,
    );
  }
  if (!lastHead) {
    throw new MediaStorageError(
      "Neon n'a pas encore rendu le fichier visible après le transfert. Le fichier n'a pas été déclaré publié ; vérifie le bucket et réessaie.",
      "MEDIA_STORAGE_OBJECT_NOT_VISIBLE",
      502,
    );
  }
  throw new MediaStorageError(
    `Le fichier est présent dans Neon, mais sa taille reçue (${lastHead.size ?? "inconnue"} octets) ne correspond pas à la taille envoyée (${expectedSize} octets).`,
    "MEDIA_STORAGE_SIZE_MISMATCH",
    502,
  );
}


export function mediaResponse(bytes, mimeType, { cache = "private, no-store, max-age=0", etag = null } = {}) {
  const headers = new Headers({
    "Content-Type": mimeType,
    "Content-Length": String(bytes.byteLength),
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-site",
    "Cache-Control": cache,
  });
  if (etag) headers.set("ETag", `"${String(etag).replaceAll('"', "")}"`);
  return new Response(bytes, { status: 200, headers });
}
