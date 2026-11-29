import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const required = [
  "src/app/page.js",
  "src/app/video-studio-pro.jsx",
  "src/app/video-studio-pro.css",
  "src/app/api/stories/route.js",
  "src/app/api/stories/[id]/view/route.js",
  "src/app/api/close-friends/route.js",
  "src/app/api/profile/media/route.js",
  "src/app/api/profile/media/[mediaId]/route.js",
  "src/app/api/health/social-features/route.js",
  "migrations/20261129_sociality_phase4_media_repair_v34.sql",
];
const missing = required.filter((file) => !fs.existsSync(path.join(root, file)));
if (missing.length) {
  console.error("SOCIALITY_PHASE4_V34_CHECK: fichiers manquants :\n" + missing.join("\n"));
  process.exit(1);
}

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const page = read("src/app/page.js");
const storyApi = read("src/app/api/stories/route.js");
const profileApi = read("src/app/api/profile/media/route.js");
const profileMediaRead = read("src/app/api/profile/media/[mediaId]/route.js");
const profileRoute = read("src/app/api/profile/route.js");
const migration = read("migrations/20261129_sociality_phase4_media_repair_v34.sql");
const health = read("src/app/api/health/social-features/route.js");
const editor = read("src/app/video-studio-pro.jsx");
const checks = [
  ["Video Studio Pro monté dans la page", page.includes('import VideoStudioPro from "./video-studio-pro.jsx"') && page.includes("<VideoStudioPro")],
  ["Verrou anti-double publication story", page.includes("storyPublishing") && page.includes("Publication en cours…")],
  ["Validation story par signature de fichier", storyApi.includes("detectStoryMediaType")],
  ["Schéma Story V32 réparé dans V34", migration.includes("CREATE TABLE IF NOT EXISTS sociality_story_media") && migration.includes("CREATE TABLE IF NOT EXISTS sociality_story_views") && migration.includes("ADD COLUMN IF NOT EXISTS media_id")],
  ["Upload avatar/banner vérifié par signature réelle", profileApi.includes("detectImageType") && profileApi.includes("return \"\";")],
  ["Lecture média compatible BYTEA/Uint8Array", profileMediaRead.includes("instanceof Uint8Array")],
  ["Lecture profil après upload non bloquante", page.includes("SOCIALITY_PROFILE_MEDIA_READBACK_FAILED") && page.includes("avatarUrl = mapped?.avatar || uploaded.url")],
  ["Sélecteurs avatar/bannière déclenchés par boutons natifs", page.includes("avatarFileInputRef.current?.click()") && page.includes("bannerFileInputRef.current?.click()")],
  ["Colonnes V27 de profil/personnalisation incluses", migration.includes("ADD COLUMN IF NOT EXISTS profile_customization") && migration.includes("ADD COLUMN IF NOT EXISTS appearance_preferences")],
  ["Table et routes média privé utilisateur V29 présentes", migration.includes("CREATE TABLE IF NOT EXISTS sociality_user_media") && fs.existsSync(path.join(root, "src/app/api/preferences/media/route.js")) && fs.existsSync(path.join(root, "src/app/api/preferences/media/[mediaId]/route.js"))],
  ["GET /api/profile utilise les colonnes couvertes par V34", profileRoute.includes("profile_customization") && migration.includes("ADD COLUMN IF NOT EXISTS profile_customization")],
  ["Diagnostic santé couvre les dépendances V27-V33", health.includes("sociality_user_media") && health.includes("profile_customization") && health.includes("migrationV34Ready")],
  ["Timeline multipistes de préparation", editor.includes("svs-timeline-clip") && editor.includes("musicFile") && editor.includes("svs-text-clip")],
  ["Sauvegarde IndexedDB des projets", editor.includes("indexedDB.open(DB_NAME")],
  ["Export local réel avec MediaRecorder", editor.includes("new MediaRecorder") && editor.includes("canvas.captureStream")],
  ["Publication serveur non simulée sans stockage objet", editor.includes("const canPublishServer = false") && editor.includes("Publication serveur · indisponible")],
];
let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
console.log(`SOCIALITY_PHASE4_V34_CHECK: OK — ${required.length} fichiers requis présents, ${checks.length} contrôles d'intégration réussis.`);
