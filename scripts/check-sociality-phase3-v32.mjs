import { readFile, stat } from "node:fs/promises";
import { access } from "node:fs/promises";

const required = [
  "public/sociality-mark.png",
  "src/app/auth-ui.jsx",
  "src/app/auth.css",
  "src/app/page.js",
  "src/lib/client/sociality-api.js",
  "src/app/api/stories/route.js",
  "src/app/api/stories/[id]/route.js",
  "src/app/api/stories/[id]/view/route.js",
  "src/app/api/stories/media/[mediaId]/route.js",
  "src/app/api/close-friends/route.js",
  "src/app/api/discover/route.js",
  "migrations/20261129_sociality_stories_discover_v32.sql",
];

for (const file of required) await access(new URL(`../${file}`, import.meta.url));

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const auth = await read("src/app/auth-ui.jsx");
const styles = await read("src/app/auth.css");
const app = await read("src/app/page.js");
const stories = await read("src/app/api/stories/route.js");
const discover = await read("src/app/api/discover/route.js");
const migration = await read("migrations/20261129_sociality_stories_discover_v32.sql");

if (!auth.includes('src="/sociality-mark.png"')) throw new Error("L'authentification n'utilise pas le logo SOCIALITY.");
if (!styles.includes("SOCIALITY V32") || !styles.includes("max-width: 520px")) throw new Error("Les styles du vrai logo ou son adaptation mobile sont absents.");
if (!app.includes('page === "Découvrir"') || !app.includes("/api/discover?")) throw new Error("L'interface Discover ou son chargement serveur est absent.");
if (!app.includes("/api/stories/${encodeURIComponent(story.id)}/view")) throw new Error("Le marquage des vues Stories est absent.");
if (!app.includes("setDiscoverData((current) => ({ ...current, posts: current.posts.map(applyReaction) }))")) throw new Error("Les réactions du fil Discover ne sont pas synchronisées à l'écran.");
if (!stories.includes("sociality_story_media") || !stories.includes("hasValidSignature")) throw new Error("L'upload média sécurisé des Stories est absent.");
if (!discover.includes("sociality_posts") || !discover.includes("sociality_follows") || !discover.includes("matchAll")) throw new Error("Discover n'est pas calculé depuis les données sociales.");
if (!migration.includes("sociality_story_views") || !migration.includes("sociality_close_friends")) throw new Error("La migration Phase 3 est incomplète.");

const logoPath = new URL("../public/sociality-mark.png", import.meta.url);
const logo = await readFile(logoPath);
const logoStat = await stat(logoPath);
if (logo[0] !== 0x89 || logo[1] !== 0x50 || logo[2] !== 0x4e || logo[3] !== 0x47) throw new Error("Le logo n'est pas un PNG valide.");
if (logoStat.size < 500) throw new Error("Le fichier logo semble vide ou incomplet.");

console.log(`SOCIALITY_PHASE3_V32_CHECK: OK — ${required.length} fichiers requis, logo de marque vérifié, Stories et Discover présents.`);
