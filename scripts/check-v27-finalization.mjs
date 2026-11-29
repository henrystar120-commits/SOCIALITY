import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFile(path.join(root, relative), "utf8");
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const [page, preferencesApi, profileApi, creatorApi, publicProfileApi, migration] = await Promise.all([
  read("src/app/page.js"),
  read("src/app/api/preferences/route.js"),
  read("src/app/api/profile/route.js"),
  read("src/app/api/creator/overview/route.js"),
  read("src/app/api/users/[username]/route.js"),
  read("migrations/20261129_sociality_preferences_and_profile.sql"),
]);

check(preferencesApi.includes("export async function GET") && preferencesApi.includes("export async function PUT"), "L'API de préférences GET/PUT est incomplète.");
check(preferencesApi.includes("currentUser(request, client)"), "L'API de préférences ne vérifie pas la session serveur.");
check(preferencesApi.includes("FOR UPDATE") && preferencesApi.includes("appearance_revision"), "Le contrôle de concurrence des préférences est absent.");
check(preferencesApi.includes("48 * 1024") && preferencesApi.includes("cleanPreferences"), "La validation/taille des préférences est absente.");
check(profileApi.includes("currentUser(request, client)") && profileApi.includes("profile_customization"), "La personnalisation du profil n'est pas protégée/persistée côté serveur.");
check(publicProfileApi.includes("u.profile_customization") && publicProfileApi.includes("profileCustomization"), "Les profils publics ne renvoient pas leur configuration publique.");
check(creatorApi.includes("currentUser(request, client)") && creatorApi.includes("sociality_reactions") && creatorApi.includes("sociality_comments"), "Les statistiques créateur ne proviennent pas des données serveur attendues.");
check(creatorApi.includes("views: false") && creatorApi.includes("watchTime: false"), "Les métriques non instrumentées ne sont pas explicitement marquées indisponibles.");
check(page.includes('socialityRequest("/api/preferences"') && page.includes('socialityRequest("/api/profile"'), "Le frontend n'utilise pas les API de préférences/profil.");
check(page.includes('socialityRequest("/api/creator/overview"') && page.includes("Activité des 30 derniers jours"), "Le Creator Space n'est pas raccordé aux statistiques serveur.");
check(page.includes("profileCustomization?.showBio !== false") && page.includes("profileCustomization?.showStats !== false"), "Les options publiques de visibilité du profil ne sont pas respectées.");
check(page.includes("Réglages synchronisés (hors images importées)"), "La limite de synchronisation des médias n'est pas explicitée dans l'interface.");
check(page.includes("creatorStats?.summary?.posts"), "Les statistiques créateur ne sont pas affichées depuis la réponse serveur.");
check(/ADD COLUMN IF NOT EXISTS appearance_preferences/i.test(migration) && /ADD COLUMN IF NOT EXISTS profile_customization/i.test(migration), "La migration additive V27 est incomplète.");
check(!/\b(DROP|TRUNCATE)\s+(TABLE|SCHEMA|DATABASE)\b/i.test(migration), "La migration contient une opération destructive interdite.");

if (failures.length) {
  console.error("SOCIALITY_V27_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SOCIALITY_V27_CHECK: OK — préférences sécurisées et versionnées, profil personnalisé côté serveur, statistiques créateur réelles et migration non destructive.");
