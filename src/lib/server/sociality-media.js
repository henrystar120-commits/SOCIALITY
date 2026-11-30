import { createHash, createHmac, randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";

/**
 * SOCIALITY media storage adapter for Vercel Node.js + Cloudflare R2 S3 API.
 * Neon stores metadata and ownership; R2 stores the actual file bytes.
 * No Cloudflare Workers-only imports or bindings are used in this module.
 */

export class MediaStorageError extends Error {
  constructor(message, code = "MEDIA_STORAGE_ERROR", status = 503) {
    super(message);
    this.name = "MediaStorageError";
    this.code = code;
    this.status = status;
  }
}

const ENV_NAMES = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
];

function envValue(name) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function readR2Config() {
  const accountId = envValue("R2_ACCOUNT_ID");
  const accessKeyId = envValue("R2_ACCESS_KEY_ID");
  const secretAccessKey = envValue("R2_SECRET_ACCESS_KEY");
  const bucket = envValue("R2_BUCKET_NAME");
  const missing = ENV_NAMES.filter((name) => !envValue(name));
  if (missing.length) return { configured: false, missing };

  const endpointValue = envValue("R2_ENDPOINT") || `https://${accountId}.r2.cloudflarestorage.com`;
  let endpoint;
  try {
    endpoint = new URL(endpointValue);
  } catch {
    throw new MediaStorageError("R2_ENDPOINT n'est pas une URL valide.", "MEDIA_STORAGE_INVALID_CONFIG", 500);
  }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new MediaStorageError("R2_ENDPOINT doit être une URL HTTPS valide, sans identifiants ni paramètres.", "MEDIA_STORAGE_INVALID_CONFIG", 500);
  }

  return {
    configured: true,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    endpoint: endpoint.origin,
  };
}

export function getMediaBucket() {
  try {
    const config = readR2Config();
    return config.configured ? config : null;
  } catch {
    return null;
  }
}

export function requireMediaBucket() {
  const config = readR2Config();
  if (!config.configured) {
    throw new MediaStorageError(
      `Le stockage R2 n'est pas configuré dans Vercel. Variables manquantes : ${config.missing.join(", ")}.`,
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
  return String(key).split("/").map((part) => encodeURIComponent(part).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
}

function validateKey(key) {
  if (!key || typeof key !== "string" || key.startsWith("/") || key.includes("\\") || /(^|\/)\.\.(?:\/|$)/.test(key) || key.length > 1024) {
    throw new MediaStorageError("Clé de stockage invalide.", "MEDIA_STORAGE_INVALID_KEY", 400);
  }
}

function normalizeHeaderValue(value) {
  return String(value ?? "").trim().replace(/[\r\n\t ]+/g, " ");
}

function cleanMetadata(metadata = {}) {
  const output = {};
  for (const [rawKey, rawValue] of Object.entries(metadata || {})) {
    const key = String(rawKey).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
    if (!key) continue;
    const value = normalizeHeaderValue(rawValue).replace(/[^\x20-\x7e]/g, " ").slice(0, 200);
    output[`x-amz-meta-${key}`] = value;
  }
  return output;
}

function makeObjectUrl(config, key) {
  const encodedKey = encodeKeyPath(key);
  const base = config.endpoint.replace(/\/$/, "");
  return new URL(`${base}/${encodeURIComponent(config.bucket)}/${encodedKey}`);
}

function signRequest({ config, method, url, payloadHash, headers, now }) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const service = "s3";
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  // These headers are part of the signature and must be added before the
  // canonical header list is calculated.
  headers.set("x-amz-date", amzDate);
  headers.set("x-amz-content-sha256", payloadHash);
  const canonicalHeadersMap = {
    host: url.host,
    ...Object.fromEntries([...headers.entries()].map(([name, value]) => [name.toLowerCase(), normalizeHeaderValue(value)])),
  };
  const headerNames = Object.keys(canonicalHeadersMap).sort();
  const canonicalHeaders = headerNames.map((name) => `${name}:${canonicalHeadersMap[name]}\n`).join("");
  const signedHeaders = headerNames.join(";");
  const canonicalRequest = [
    method,
    url.pathname,
    "",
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
  headers.set("authorization", `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`);
}

async function requestR2(method, key, options = {}) {
  validateKey(key);
  const config = requireMediaBucket();
  const url = makeObjectUrl(config, key);
  const body = options.body == null ? null : Buffer.from(options.body);
  const payloadHash = sha256(body || Buffer.alloc(0));
  const headers = new Headers();
  if (options.mimeType) headers.set("content-type", normalizeHeaderValue(options.mimeType));
  if (options.cacheControl) headers.set("cache-control", normalizeHeaderValue(options.cacheControl));
  for (const [name, value] of Object.entries(cleanMetadata(options.metadata))) headers.set(name, value);

  const now = new Date();
  signRequest({ config, method, url, payloadHash, headers, now });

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
      `Connexion au stockage R2 impossible (${error?.name || "réseau"}).`,
      "MEDIA_STORAGE_NETWORK_ERROR",
      503,
    );
  }

  if (response.status === 404 && options.allowNotFound) return null;
  if (!response.ok) {
    // Do not expose response bodies, which may contain infrastructure details.
    const code = response.status === 403 ? "MEDIA_STORAGE_ACCESS_DENIED" : `MEDIA_STORAGE_HTTP_${response.status}`;
    throw new MediaStorageError(`Le stockage R2 a refusé l'opération ${method} (HTTP ${response.status}).`, code, response.status === 403 ? 503 : 502);
  }
  return response;
}

export async function putMediaObject({ key, bytes, mimeType, metadata = {} }) {
  if (!mimeType || typeof mimeType !== "string") {
    throw new MediaStorageError("Type MIME du média manquant.", "MEDIA_STORAGE_INVALID_MIME", 400);
  }
  const body = Buffer.from(bytes || []);
  if (!body.byteLength) throw new MediaStorageError("Le fichier média est vide.", "MEDIA_STORAGE_EMPTY_FILE", 400);
  const response = await requestR2("PUT", key, {
    body,
    mimeType,
    cacheControl: "private, no-store, max-age=0",
    metadata,
  });
  const etag = response.headers.get("etag")?.replace(/^"|"$/g, "") || null;
  return { storageProvider: "r2", storageKey: key, etag };
}

export async function getMediaObject(key) {
  if (!key) return null;
  const response = await requestR2("GET", key, { allowNotFound: true });
  if (!response) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    bytes,
    etag: response.headers.get("etag")?.replace(/^"|"$/g, "") || null,
    size: Number(response.headers.get("content-length")) || bytes.byteLength,
  };
}

export async function deleteMediaObject(key) {
  if (!key) return;
  await requestR2("DELETE", key);
}

export async function readMediaRow(row, legacyColumn = "media_data") {
  if (!row) return null;
  if (row.storage_provider === "r2") {
    if (!row.storage_key) throw new MediaStorageError("Référence R2 absente pour ce média.", "MEDIA_STORAGE_REFERENCE_MISSING", 500);
    const stored = await getMediaObject(row.storage_key);
    if (!stored) return null;
    if (Number(row.size_bytes) > 0 && stored.bytes.byteLength !== Number(row.size_bytes)) {
      throw new MediaStorageError("La taille du média dans R2 ne correspond pas aux métadonnées Neon.", "MEDIA_STORAGE_SIZE_MISMATCH", 502);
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
    try { missing = readR2Config().missing || []; } catch { missing = ["R2_ENDPOINT"] ; }
    return { configured: false, writable: false, readable: false, deletable: false, missing, reason: `Variables Vercel manquantes : ${missing.join(", ")}` };
  }

  const key = `__health/${randomUUID()}.txt`;
  const payload = Buffer.from("sociality-media-health-check", "utf8");
  let uploaded = false;
  try {
    await putMediaObject({ key, bytes: payload, mimeType: "text/plain", metadata: { purpose: "health-check" } });
    uploaded = true;
    const object = await getMediaObject(key);
    const readable = Boolean(object && object.bytes.length === payload.length && object.bytes.every((value, index) => value === payload[index]));
    await deleteMediaObject(key);
    return { configured: true, writable: true, readable, deletable: true, ready: readable };
  } catch (error) {
    if (uploaded) await deleteMediaObject(key).catch(() => {});
    return { configured: true, writable: false, readable: false, deletable: false, ready: false, reason: error?.message || "Échec du test R2", code: error?.code || "MEDIA_STORAGE_PROBE_FAILED" };
  }
}

export function mediaSignatureMatches(bytes, mimeType) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const ascii = (start, end) => Buffer.from(data.subarray(start, end)).toString("ascii");
  if (mimeType === "image/jpeg") return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (mimeType === "image/png") return data.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => data[i] === v);
  if (mimeType === "image/webp") return data.length >= 12 && ascii(0,4) === "RIFF" && ascii(8,12) === "WEBP";
  if (["video/mp4", "video/quicktime", "audio/mp4", "audio/m4a", "audio/x-m4a"].includes(mimeType)) return data.length >= 12 && ascii(4,8) === "ftyp";
  if (mimeType === "video/webm" || mimeType === "audio/webm") return data.length >= 4 && data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3;
  if (mimeType === "audio/ogg") return data.length >= 4 && ascii(0,4) === "OggS";
  if (mimeType === "audio/wav" || mimeType === "audio/x-wav") return data.length >= 12 && ascii(0,4) === "RIFF" && ascii(8,12) === "WAVE";
  if (mimeType === "audio/mpeg") return data.length >= 3 && (ascii(0,3) === "ID3" || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0));
  return false;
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
