import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

const globalForSocialityFiles = globalThis;

export const MEDIA_BUCKET = process.env.NEON_STORAGE_BUCKET || "uploads";

export const MEDIA_POLICIES = Object.freeze({
  avatar: { maxBytes: 10 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"] },
  banner: { maxBytes: 15 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"] },
  wallpaper: { maxBytes: 25 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm", "video/quicktime"] },
  post: { maxBytes: 30 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm", "video/quicktime"] },
  story: { maxBytes: 30 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm", "video/quicktime"] },
  message: { maxBytes: 30 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/webm", "audio/ogg"] },
  video: { maxBytes: 100 * 1024 * 1024, types: ["video/mp4", "video/webm", "video/quicktime"] },
  audio: { maxBytes: 30 * 1024 * 1024, types: ["audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/webm", "audio/ogg"] },
  asset: { maxBytes: 100 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif", "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/webm", "audio/ogg"] },
});

export function getSocialityFiles() {
  if (globalForSocialityFiles.__socialityFiles) return globalForSocialityFiles.__socialityFiles;

  const required = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT_URL_S3", "AWS_REGION"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    const error = new Error(`Neon Object Storage is not configured. Missing: ${missing.join(", ")}`);
    error.code = "NEON_STORAGE_NOT_CONFIGURED";
    throw error;
  }

  const files = new Files({ adapter: neon({ bucket: MEDIA_BUCKET }) });
  globalForSocialityFiles.__socialityFiles = files;
  return files;
}


export function baseMediaContentType(value) {
  return String(value || "").split(";", 1)[0].trim().toLowerCase();
}

export function safeMediaExtension(contentType) {
  const map = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/avif": "avif",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/wav": "wav",
    "audio/webm": "weba",
    "audio/ogg": "ogg",
  };
  return map[baseMediaContentType(contentType)] || "bin";
}

export function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function sameOriginRequest(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
