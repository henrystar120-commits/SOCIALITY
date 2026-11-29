import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const required = [
  "src/app/auth-ui.jsx",
  "src/app/auth.css",
  "src/app/page.js",
  "src/app/api/profile/route.js",
  "src/app/api/profile/media/route.js",
  "src/app/api/profile/media/[mediaId]/route.js",
  "src/app/api/preferences/route.js",
  "src/app/api/users/[username]/route.js",
  "src/lib/client/sociality-api.js",
  "migrations/20261129_sociality_profile_media_v31.sql",
  "public/auth/sociality-cyber-night.jpg",
  "public/auth/sociality-golden-hour.jpg",
  "public/auth/sociality-blue-depth.jpg",
];
const failures = [];
for (const rel of required) {
  try { await stat(resolve(root, rel)); }
  catch { failures.push(`Fichier manquant : ${rel}`); }
}
for (const rel of required.filter((item) => item.endsWith(".jpg"))) {
  try {
    const bytes = await readFile(resolve(root, rel));
    if (bytes.length < 10 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) failures.push(`Signature JPEG incorrecte : ${rel}`);
  } catch { /* Already reported as missing. */ }
}
const auth = await readFile(resolve(root, "src/app/auth-ui.jsx"), "utf8").catch(() => "");
for (const asset of ["sociality-cyber-night.jpg", "sociality-golden-hour.jpg", "sociality-blue-depth.jpg"]) {
  if (!auth.includes(asset)) failures.push(`L'écran d'authentification ne référence pas ${asset}`);
}
if (failures.length) {
  console.error("SOCIALITY_V31_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`SOCIALITY_V31_CHECK: OK — ${required.length} fichiers présents, 3 JPEG vérifiés et 3 ambiances référencées.`);
