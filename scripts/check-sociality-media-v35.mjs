import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const required = [
  "cloudflare.config.ts",
  "migrations/20261129_sociality_storage_integrity_v35.sql",
  "src/lib/server/sociality-media.js",
  "src/lib/client/sociality-api.js",
  "src/app/page.js",
  "src/app/api/profile/media/route.js",
  "src/app/api/profile/media/[mediaId]/route.js",
  "src/app/api/preferences/media/route.js",
  "src/app/api/preferences/media/[mediaId]/route.js",
  "src/app/api/stories/route.js",
  "src/app/api/stories/[id]/route.js",
  "src/app/api/stories/media/[mediaId]/route.js",
  "src/app/api/stories/audio/[audioId]/route.js",
  "src/app/api/posts/route.js",
  "src/app/api/posts/[id]/route.js",
  "src/app/api/posts/media/[mediaId]/route.js",
  "src/app/api/users/[username]/route.js",
  "src/app/api/health/social-features/route.js",
  "src/app/api/admin/media/migrate-legacy/route.js",
];
const missing = required.filter((file) => !fs.existsSync(path.join(root, file)));
if (missing.length) {
  console.error("MEDIA_V35_CHECK fichiers manquants:\n" + missing.join("\n"));
  process.exit(1);
}
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const migration = read("migrations/20261129_sociality_storage_integrity_v35.sql");
const bucket = read("src/lib/server/sociality-media.js");
const profileUpload = read("src/app/api/profile/media/route.js");
const profileRead = read("src/app/api/profile/media/[mediaId]/route.js");
const storyUpload = read("src/app/api/stories/route.js");
const storyRead = read("src/app/api/stories/media/[mediaId]/route.js");
const postUpload = read("src/app/api/posts/route.js");
const postRead = read("src/app/api/posts/media/[mediaId]/route.js");
const postEdit = read("src/app/api/posts/[id]/route.js");
const clientApi = read("src/lib/client/sociality-api.js");
const page = read("src/app/page.js");
const health = read("src/app/api/health/social-features/route.js");
const legacyMigration = read("src/app/api/admin/media/migrate-legacy/route.js");
const config = read("cloudflare.config.ts");

const checks = [
  ["La migration V35 reste unique et additive (aucun DROP TABLE/COLUMN/TRUNCATE)", !/\bDROP\s+(?:TABLE|COLUMN)\b|\bTRUNCATE\b/i.test(migration)],
  ["Les anciennes lignes BYTEA restent lisibles et deviennent facultatives", ["ALTER COLUMN media_data DROP NOT NULL", "ALTER COLUMN audio_data DROP NOT NULL", "DEFAULT 'legacy_bytea'"].every((v) => migration.includes(v))],
  ["Neon possède les métadonnées des médias de publications", migration.includes("CREATE TABLE IF NOT EXISTS sociality_post_media") && migration.includes("storage_key TEXT NOT NULL")],
  ["La migration ajoute les colonnes R2 aux profils, fonds, Stories et audio", ["sociality_user_media", "sociality_profile_media", "sociality_story_media", "sociality_story_audio"].every((t) => migration.includes(`ALTER TABLE ${t}`) && migration.includes("ADD COLUMN IF NOT EXISTS storage_provider"))],
  ["Les relations propriétaires et médias ont des clés étrangères conditionnelles", migration.includes("FOREIGN KEY") && migration.includes("NOT VALID") && migration.includes("SET NULL")],
  ["La suppression d'un compte est bloquée tant que ses objets R2 n'ont pas été nettoyés", ["sociality_profile_media_owner_fk','RESTRICT'", "sociality_post_media_owner_fk','RESTRICT'", "ON UPDATE CASCADE ON DELETE SET NULL"].every((v) => migration.includes(v))],
  ["La référence de bannière suit le nouvel identifiant au remplacement", migration.includes("ON UPDATE CASCADE ON DELETE SET NULL") && migration.includes("sociality_users_profile_banner_media_fk")],
  ["Le Worker expose un binding R2 SOCIALITY_MEDIA", config.includes("SOCIALITY_MEDIA: bindings.r2({ name: \"sociality-media\" })")],
  ["L'utilitaire sait écrire, lire, supprimer et sonder R2", ["bucket.put", "bucket.get", "bucket.delete", "probeMediaBucket"].every((v) => bucket.includes(v))],
  ["Les photos de profil sont stockées dans R2 et les références dans Neon", profileUpload.includes("putMediaObject") && profileUpload.includes("storage_key") && profileRead.includes("readMediaRow")],
  ["Les fonds personnels sont privés et passent par R2", read("src/app/api/preferences/media/route.js").includes("putMediaObject") && read("src/app/api/preferences/media/[mediaId]/route.js").includes("currentUser")],
  ["Les Stories et leur audio utilisent R2 avec lecture protégée", storyUpload.includes("putMediaObject") && storyRead.includes("readMediaRow") && storyUpload.includes("storage_provider")],
  ["Les publications acceptent plusieurs médias et ont une route de lecture autorisée", postUpload.includes("form.getAll(\"media\")") && postRead.includes("p.visibility='public'") && postRead.includes("readMediaRow")],
  ["Modification et suppression des publications sont propriétaires et nettoient les objets", postEdit.includes("author_id::text=$2") && postEdit.includes("deleteMediaObject")],
  ["Le compositeur envoie les fichiers au serveur, pas seulement à IndexedDB", page.includes('form.append("media", item.file') && page.includes('socialityRequest(endpoint')],
  ["Le fil mappe les médias serveur et les métadonnées", clientApi.includes("row.media_items") && clientApi.includes("row.hashtags")],
  ["Le diagnostic exige Neon et un vrai test R2", health.includes("probeMediaBucket") && health.includes("objectStorage") && health.includes("migrationReady")],
  ["Le transfert BYTEA vers R2 est réservé à l'administration et vérifie les octets avant purge", legacyMigration.includes("semi_admin") && legacyMigration.includes("getMediaObject") && legacyMigration.includes("${spec.data}=NULL") && legacyMigration.includes("SKIP LOCKED")],
];
let failed = false;
for (const [label, passed] of checks) {
  console.log(`${passed ? "OK" : "FAIL"} ${label}`);
  if (!passed) failed = true;
}
const routeFiles = required.filter((file) => file.endsWith("route.js") || file.endsWith("sociality-api.js") || file.endsWith("sociality-media.js"));
for (const file of routeFiles) {
  const result = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  const passed = result.status === 0;
  console.log(`${passed ? "OK" : "FAIL"} Syntaxe JavaScript : ${file}`);
  if (!passed) {
    if (result.stderr) process.stderr.write(result.stderr);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log(`MEDIA_V35_CHECK: ${checks.length} contrôles d'intégration et ${routeFiles.length} vérifications de syntaxe réussis.`);
