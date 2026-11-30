import { env } from "cloudflare:workers";

export class MediaStorageError extends Error {
  constructor(message, code = "MEDIA_STORAGE_ERROR") {
    super(message);
    this.name = "MediaStorageError";
    this.code = code;
  }
}

export function getMediaBucket() {
  try {
    const bucket = env?.SOCIALITY_MEDIA;
    return bucket && typeof bucket.put === "function" && typeof bucket.get === "function" ? bucket : null;
  } catch {
    return null;
  }
}

export function requireMediaBucket() {
  const bucket = getMediaBucket();
  if (!bucket) throw new MediaStorageError(
    "Le stockage objet SOCIALITY_MEDIA n'est pas configuré. Ajoute le binding R2 SOCIALITY_MEDIA au Worker et associe-le au bucket sociality-media.",
    "MEDIA_STORAGE_NOT_CONFIGURED",
  );
  return bucket;
}

export function safeFileName(value = "media") {
  const base = String(value || "media").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return base.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/\.{2,}/g, ".").replace(/^[-.]+|[-.]+$/g, "").slice(0, 90) || "media";
}

export async function putMediaObject({ key, bytes, mimeType, metadata = {} }) {
  if (!key || typeof key !== "string" || key.startsWith("/") || key.includes("\\") || /(^|\/)\.\.(?:\/|$)/.test(key)) {
    throw new MediaStorageError("Clé de stockage invalide.", "MEDIA_STORAGE_INVALID_KEY");
  }
  const bucket = requireMediaBucket();
  const result = await bucket.put(key, bytes, {
    httpMetadata: { contentType: mimeType, cacheControl: "private, max-age=0, no-store" },
    customMetadata: Object.fromEntries(Object.entries(metadata).map(([k, v]) => [String(k).slice(0, 64), String(v).slice(0, 256)])),
  });
  if (!result) throw new MediaStorageError("Le stockage objet n'a pas confirmé l'écriture du média.", "MEDIA_STORAGE_WRITE_FAILED");
  return { storageProvider: "r2", storageKey: key, etag: result.etag || null };
}

export async function getMediaObject(key) {
  if (!key) return null;
  const bucket = requireMediaBucket();
  const object = await bucket.get(key);
  if (!object) return null;
  const bytes = new Uint8Array(await object.arrayBuffer());
  return { bytes, etag: object.httpEtag || object.etag || null, size: object.size ?? bytes.byteLength };
}

export async function deleteMediaObject(key) {
  if (!key) return;
  const bucket = requireMediaBucket();
  await bucket.delete(key);
}

export async function readMediaRow(row, legacyColumn = "media_data") {
  if (!row) return null;
  if (row.storage_provider === "r2") {
    if (!row.storage_key) throw new MediaStorageError("Référence R2 absente pour ce média.", "MEDIA_STORAGE_REFERENCE_MISSING");
    const stored = await getMediaObject(row.storage_key);
    if (!stored) return null;
    if (Number(row.size_bytes) > 0 && stored.bytes.byteLength !== Number(row.size_bytes)) {
      throw new MediaStorageError("La taille du média dans R2 ne correspond pas aux métadonnées Neon.", "MEDIA_STORAGE_SIZE_MISMATCH");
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
  const bucket = getMediaBucket();
  if (!bucket) return { configured: false, writable: false, readable: false, deletable: false, reason: "R2 binding SOCIALITY_MEDIA absent" };
  const key = `__health/${crypto.randomUUID()}.txt`;
  const payload = new TextEncoder().encode("sociality-media-health-check");
  try {
    const put = await bucket.put(key, payload, { httpMetadata: { contentType: "text/plain" } });
    if (!put) return { configured: true, writable: false, readable: false, deletable: false, reason: "R2 PUT non confirmé" };
    const object = await bucket.get(key);
    const bytes = object ? new Uint8Array(await object.arrayBuffer()) : null;
    const readable = Boolean(bytes && bytes.length === payload.length && bytes.every((value, index) => value === payload[index]));
    await bucket.delete(key);
    return { configured: true, writable: true, readable, deletable: true, ready: readable };
  } catch (error) {
    try { await bucket.delete(key); } catch {}
    return { configured: true, writable: false, readable: false, deletable: false, reason: error?.message || "Échec du test R2" };
  }
}


export function mediaSignatureMatches(bytes, mimeType) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const ascii = (start, end) => Buffer.from(data.subarray(start, end)).toString("ascii");
  if (mimeType === "image/jpeg") return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (mimeType === "image/png") return data.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => data[i] === v);
  if (mimeType === "image/webp") return data.length >= 12 && ascii(0,4) === "RIFF" && ascii(8,12) === "WEBP";
  if (mimeType === "video/mp4" || mimeType === "video/quicktime" || mimeType === "audio/mp4" || mimeType === "audio/m4a" || mimeType === "audio/x-m4a") return data.length >= 12 && ascii(4,8) === "ftyp";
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
