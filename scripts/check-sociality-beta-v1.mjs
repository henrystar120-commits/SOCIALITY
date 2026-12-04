import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (file) => readFile(resolve(root, file), "utf8");
const failMessages = [];
const requireText = (source, token, label) => {
  if (!source.includes(token)) failMessages.push(`${label} : élément manquant (${token}).`);
};

const [pkgText, lockText, layout, manifest, worker, studio, media, uploadRoute, readRoute, page, betaCss] = await Promise.all([
  read("package.json"),
  read("package-lock.json"),
  read("src/app/layout.js"),
  read("src/app/manifest.js"),
  read("public/sw.js"),
  read("src/app/video-studio-pro.jsx"),
  read("src/lib/server/sociality-media.js"),
  read("src/app/api/posts/video-upload/route.js"),
  read("src/app/api/posts/media/[mediaId]/route.js"),
  read("src/app/page.js"),
  read("src/app/sociality-beta-v1.css"),
]);
const pkg = JSON.parse(pkgText);
const lock = JSON.parse(lockText);

for (const name of ["files-sdk", "@aws-sdk/client-s3", "@aws-sdk/s3-presigned-post", "@aws-sdk/s3-request-presigner"]) {
  requireText(JSON.stringify(pkg.dependencies || {}), `"${name}"`, `package.json/${name}`);
  if (!lock.packages?.[`node_modules/${name}`]) failMessages.push(`package-lock.json : paquet installé absent (${name}).`);
  if (lock.packages?.[""]?.dependencies?.[name] !== pkg.dependencies?.[name]) failMessages.push(`package.json/package-lock.json désalignés pour ${name}.`);
}

for (const name of ["createMediaUploadTicket", "verifyMediaUploadTicket", "createPresignedMediaUpload", "createPresignedMediaDownload", "headMediaObject", "getMediaObjectPrefix", "mediaSignatureMatches"]) {
  requireText(media, `function ${name}`, `sociality-media.js/${name}`);
}
requireText(uploadRoute, "await createPresignedMediaUpload", "Route de préparation vidéo");
requireText(uploadRoute, "await waitForUploadedMediaObject", "Route de finalisation vidéo avec vérification différée Neon");
requireText(media, "headMediaObject(key)", "Vérificateur partagé : HEAD Neon");
requireText(media, "getMediaObjectPrefix(key, 16)", "Vérificateur partagé : lecture de signature binaire");
requireText(media, "mediaSignatureMatches(prefix, mimeType)", "Vérificateur partagé : validation de signature binaire");
requireText(readRoute, "await createPresignedMediaDownload", "Route de lecture vidéo");

requireText(studio, "onPublish", "Video Studio raccordé au callback de publication");
requireText(studio, "await onPublish(exportFile", "Action de publication réelle");
if (studio.includes("const canPublishServer = false") || studio.includes("Publication serveur · indisponible")) {
  failMessages.push("Le blocage fixe de publication serveur est toujours présent dans Video Studio.");
}
requireText(studio, "Publier sur SOCIALITY", "Bouton de publication vidéo");
requireText(page, "onPublish={publishStudioVideo}", "Raccordement du Video Studio à l'API de publication");

requireText(page, "sociality-note-card", "Cartes Notes avec classe dédiée");
requireText(page, 'main > section.sociality-notes-panel > .sociality-note-strip', "Correction de la règle claire qui blanchissait la bande Notes");
requireText(page, 'background:#0d1219 !important; background-image:none !important', "Fond graphite de la bande Notes dans Messages");
requireText(betaCss, ".sociality-note-card", "Styles Notes mode sombre");
requireText(betaCss, "background: #171e29 !important", "Fond Notes sombre");

requireText(layout, "PwaInstallPrompt", "Composant d'installation PWA");
requireText(layout, "manifest: \"/manifest.webmanifest\"", "Lien du manifeste PWA");
requireText(manifest, "display: \"standalone\"", "Manifeste installable");
requireText(manifest, "sociality-pwa-192.png", "Icône PWA 192");
requireText(manifest, "sociality-pwa-512.png", "Icône PWA 512");
requireText(worker, "self.addEventListener(\"install\"", "Service worker install");
requireText(worker, "url.pathname.startsWith(\"/api/\")", "Exclusion des API privées du cache PWA");

for (const file of ["public/sw.js", "public/offline.html", "public/sociality-pwa-192.png", "public/sociality-pwa-512.png", "public/sociality-pwa-maskable-512.png"]) {
  try { await readFile(resolve(root, file)); } catch { failMessages.push(`Fichier PWA absent : ${file}.`); }
}

if (failMessages.length) {
  console.error("SOCIALITY_BETA_V1_CHECK: FAILED");
  for (const message of failMessages) console.error(`- ${message}`);
  process.exit(1);
}
console.log("SOCIALITY_BETA_V1_CHECK: OK — publication vidéo raccordée, médias Neon, notes sombres, manifest PWA, icônes et service worker contrôlés.");
