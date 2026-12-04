import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (path) => readFile(resolve(root, path), "utf8");
const fail = (message) => {
  console.error(`SOCIALITY_MEDIA_V45_CHECK: FAILED — ${message}`);
  process.exitCode = 1;
};

const [pkgText, lockText, storageText, mediaText, uploadRoute, readRoute] = await Promise.all([
  read("package.json"),
  read("package-lock.json"),
  read("src/lib/server/sociality-storage.js"),
  read("src/lib/server/sociality-media.js"),
  read("src/app/api/posts/video-upload/route.js"),
  read("src/app/api/posts/media/[mediaId]/route.js"),
]);

const pkg = JSON.parse(pkgText);
const lock = JSON.parse(lockText);
const requiredPackages = [
  "files-sdk",
  "@aws-sdk/client-s3",
  "@aws-sdk/s3-presigned-post",
  "@aws-sdk/s3-request-presigner",
];
for (const name of requiredPackages) {
  if (!pkg.dependencies?.[name]) fail(`Dépendance absente de package.json : ${name}`);
  if (!lock.packages?.["node_modules/" + name]) fail(`Dépendance absente de package-lock.json : ${name}`);
  if (lock.packages?.[""]?.dependencies?.[name] !== pkg.dependencies?.[name]) {
    fail(`package.json et package-lock.json ne sont pas alignés pour ${name}`);
  }
}

if (!storageText.includes('from "files-sdk"') || !storageText.includes('from "files-sdk/neon"')) {
  fail("L'adaptateur Neon Files SDK n'est pas correctement importé.");
}

const exports = new Set([...mediaText.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)].map((match) => match[1]));
const requiredExports = [
  "createMediaUploadTicket",
  "verifyMediaUploadTicket",
  "createPresignedMediaUpload",
  "createPresignedMediaDownload",
  "headMediaObject",
  "getMediaObjectPrefix",
  "deleteMediaObject",
  "mediaSignatureMatches",
  "safeFileName",
  "readMediaRow",
  "mediaResponse",
];
for (const name of requiredExports) {
  if (!exports.has(name)) fail(`Export média manquant : ${name}`);
}

for (const name of [
  "createMediaUploadTicket",
  "verifyMediaUploadTicket",
  "createPresignedMediaUpload",
  "waitForUploadedMediaObject",
]) {
  if (!uploadRoute.includes(name)) fail(`La route video-upload n'utilise plus ${name}.`);
}
if (!mediaText.includes("waitForUploadedMediaObject") ||
    !mediaText.includes("headMediaObject(key)") ||
    !mediaText.includes("getMediaObjectPrefix(key, 16)") ||
    !mediaText.includes("mediaSignatureMatches(prefix, mimeType)")) {
  fail("La vérification différée du fichier Neon (HEAD + signature binaire) est absente.");
}
if (!/await\s+createPresignedMediaUpload\s*\(/.test(uploadRoute)) {
  fail("La génération de l'URL vidéo présignée doit être attendue (await).");
}
if (!/await\s+createPresignedMediaDownload\s*\(/.test(readRoute)) {
  fail("La génération de l'URL média de lecture doit être attendue (await).");
}

if (process.exitCode) process.exit(process.exitCode);
console.log("SOCIALITY_MEDIA_V45_CHECK: OK — dépendances Neon/S3, tickets signés, URL présignées et routes vidéo cohérents.");
