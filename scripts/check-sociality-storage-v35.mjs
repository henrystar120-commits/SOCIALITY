import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const required = [
  "src/app/page.js",
  "public/sociality-city-wallpaper.png",
  "public/sociality-crown-wallpaper.jpg",
  "src/app/api/preferences/route.js",
  "src/app/api/preferences/media/route.js",
  "src/app/api/preferences/media/[mediaId]/route.js",
  "src/app/api/profile/route.js",
  "src/app/api/profile/media/route.js",
  "src/app/api/profile/media/[mediaId]/route.js",
  "src/app/api/users/[username]/route.js",
  "src/app/api/stories/route.js",
  "src/app/api/stories/[id]/view/route.js",
  "src/app/api/stories/[id]/responses/route.js",
  "src/app/api/stories/media/[mediaId]/route.js",
  "src/app/api/stories/audio/[audioId]/route.js",
  "src/app/api/story-highlights/route.js",
  "src/app/api/story-highlights/[id]/route.js",
  "src/app/api/discover/route.js",
  "src/app/api/discover/hidden/route.js",
  "src/app/api/health/social-features/route.js",
  "migrations/20261129_sociality_preferences_and_profile.sql",
  "migrations/20261129_sociality_private_wallpaper_media.sql",
  "migrations/20261129_sociality_messaging_groups.sql",
  "migrations/20261129_sociality_profile_media_v31.sql",
  "migrations/20261129_sociality_stories_discover_v32.sql",
  "migrations/20261129_sociality_stories_discover_v33.sql",
  "migrations/20261129_sociality_phase4_media_repair_v34.sql",
  "migrations/20261129_sociality_storage_integrity_v35.sql",
];
const missing = required.filter((file) => !fs.existsSync(path.join(root, file)));
if (missing.length) {
  console.error("SOCIALITY_V35_CHECK: fichiers manquants :\n" + missing.join("\n"));
  process.exit(1);
}

const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const migration = read("migrations/20261129_sociality_storage_integrity_v35.sql");
const page = read("src/app/page.js");
const health = read("src/app/api/health/social-features/route.js");
const stories = read("src/app/api/stories/route.js");
const discover = read("src/app/api/discover/route.js");
const wallpaperUpload = read("src/app/api/preferences/media/route.js");
const wallpaperRead = read("src/app/api/preferences/media/[mediaId]/route.js");

if (!fs.existsSync(path.join(root, "src/lib/server/sociality.js"))) {
  console.warn("INFO Le helper serveur src/lib/server/sociality.js doit être conservé dans le dépôt existant (il n'est volontairement pas inclus dans ce patch).");
}

const checks = [
  ["V35 est additive et ne détruit pas de données", !/\b(?:DROP|TRUNCATE)\b/i.test(migration)],
  ["V35 ajoute expires_at avant les index Stories", migration.indexOf("ADD COLUMN IF NOT EXISTS expires_at") < migration.indexOf("sociality_stories_active_created_idx")],
  ["V35 préserve les tables de stockage cumulées", ["sociality_user_media", "sociality_profile_media", "sociality_story_media", "sociality_story_audio"].every((name) => migration.includes(`CREATE TABLE IF NOT EXISTS ${name}`))],
  ["V35 restaure les tables Discover et réponses Stories", ["sociality_discover_hidden_posts", "sociality_story_responses", "sociality_story_highlights"].every((name) => migration.includes(`CREATE TABLE IF NOT EXISTS ${name}`))],
  ["Le fond d'écran global a une priorité CSS explicite", page.includes('data-wallpaper-priority={wallpaperScope === "global" ? "global" : "section"}') && page.includes('data-wallpaper-scope="global"][data-visual-tone="light"]')],
  ["Les styles prêts à l'emploi sont globaux", page.includes('const applyThemePreset = (preset) => {') && page.includes('setWallpaperScope("global");')],
  ["Minimal possède son vrai fond architectural", page.includes('wallpaperStyle === "minimal"') && fs.existsSync(path.join(root, "public/sociality-city-wallpaper.png"))],
  ["Le fond Couronne référencé existe bien", fs.existsSync(path.join(root, "public/sociality-crown-wallpaper.jpg"))],
  ["Les fonds détectent leur vrai format binaire", wallpaperUpload.includes("function detectImageType(bytes)") && wallpaperUpload.includes("detectedMime")],
  ["La lecture d'un fond vérifie taille et signature", wallpaperRead.includes("bytes.byteLength !== Number(row.size_bytes)") && wallpaperRead.includes("matchesSignature(mime, bytes)")],
  ["L'API Stories confirme le schéma Story", stories.includes("media_url") && stories.includes("audio_url")],
  ["Discover signale les colonnes/tables absentes", discover.includes('error?.code === "42P01" || error?.code === "42703"')],
  ["Le diagnostic PostgreSQL contrôle Discover et V35", health.includes("sociality_posts") && health.includes("sociality_discover_hidden_posts") && health.includes("migrationV35Ready")],
];
let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
console.log(`SOCIALITY_V35_CHECK: OK — ${required.length} prérequis trouvés, ${checks.length} contrôles réussis.`);
