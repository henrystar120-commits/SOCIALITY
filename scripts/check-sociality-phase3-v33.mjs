import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const required = [
  "src/app/page.js",
  "src/lib/client/sociality-api.js",
  "src/app/api/stories/route.js",
  "src/app/api/stories/[id]/route.js",
  "src/app/api/stories/[id]/view/route.js",
  "src/app/api/stories/[id]/responses/route.js",
  "src/app/api/stories/media/[mediaId]/route.js",
  "src/app/api/stories/audio/[audioId]/route.js",
  "src/app/api/story-highlights/route.js",
  "src/app/api/story-highlights/[id]/route.js",
  "src/app/api/close-friends/route.js",
  "src/app/api/discover/route.js",
  "src/app/api/discover/hidden/route.js",
  "migrations/20261129_sociality_stories_discover_v32.sql",
  "migrations/20261129_sociality_stories_discover_v33.sql",
];

const failures = [];
for (const file of required) {
  try { await stat(resolve(root, file)); }
  catch { failures.push(`Fichier requis absent : ${file}`); }
}
const read = (file) => readFile(resolve(root, file), "utf8").catch(() => "");
const app = await read("src/app/page.js");
const storyApi = await read("src/app/api/stories/route.js");
const storyResponses = await read("src/app/api/stories/[id]/responses/route.js");
const storyHighlights = await read("src/app/api/story-highlights/route.js");
const storyAudio = await read("src/app/api/stories/audio/[audioId]/route.js");
const storyDelete = await read("src/app/api/stories/[id]/route.js");
const discover = await read("src/app/api/discover/route.js");
const discoverHidden = await read("src/app/api/discover/hidden/route.js");
const adapter = await read("src/lib/client/sociality-api.js");
const migration = await read("migrations/20261129_sociality_stories_discover_v33.sql");

for (const [label, source, tokens] of [
  ["Stories API", storyApi, ["currentUser", "hasValidSignature", "hasValidAudioSignature", "sociality_story_media", "sociality_story_audio", "interactive", "close_friends"]],
  ["Story interactions", storyResponses, ["sociality_story_responses", "type === \"question\"", "correctOptionId", "answersResult"]],
  ["Highlights", storyHighlights, ["sociality_story_highlights", "audience", "owner_id", "mediaSuffix"]],
  ["Audio privé", storyAudio, ["currentUser", "Cache-Control", "sociality_story_audio", "sociality_follows", "sociality_close_friends"]],
  ["Suppression Story", storyDelete, ["sociality_story_responses", "sociality_story_highlights", "sociality_story_media", "sociality_story_audio", "BEGIN", "COMMIT"]],
  ["Discover", discover, ["PAGE_SIZE = 24", "decodeCursor", "nextCursor", "sociality_reactions", "sociality_comments", "sociality_follows", "sociality_discover_hidden_posts", "matchAll"]],
  ["Masquage Discover", discoverHidden, ["currentUser", "INSERT INTO sociality_discover_hidden_posts", "DELETE FROM sociality_discover_hidden_posts"]],
  ["Interface Stories/Discover", app, ["loadMoreDiscover", "hideDiscoverPost", "resetDiscoverHidden", "submitStoryQuestion", "storyAudio", "storyInteractiveLink", "story-highlights", "Charger plus de publications"]],
  ["Adaptateur client", adapter, ["audio: row.audio_url", "interactive: row.interactive"]],
  ["Migration V33", migration, ["ADD COLUMN IF NOT EXISTS interactive", "ADD COLUMN IF NOT EXISTS audio_id", "sociality_story_responses", "sociality_story_highlights", "sociality_discover_hidden_posts", "sociality_story_audio"]],
]) {
  for (const token of tokens) if (!source.includes(token)) failures.push(`${label} : élément manquant (${token})`);
}

if (!/protocol\s*!==\s*["']https:["']/.test(storyApi)) failures.push("Le sticker de lien n'impose pas HTTPS.");
if (!storyApi.includes("correctOptionId") || !storyApi.includes("isOwner && value.type === \"quiz\"")) failures.push("La bonne réponse du quiz n'est pas masquée aux autres utilisateurs.");
if (!storyResponses.includes("const answersResult = isOwner ? await client.query")) failures.push("Les réponses libres de Story doivent être réservées au propriétaire.");
if (!storyAudio.includes("private, no-store")) failures.push("Les médias audio privés ne sont pas marqués no-store.");
if (!discover.includes("ORDER BY") || !discover.includes("LIMIT $7")) failures.push("La pagination Discover n'utilise pas sa limite paramétrée.");

if (failures.length) {
  console.error("SOCIALITY_PHASE3_V33_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`SOCIALITY_PHASE3_V33_CHECK: OK — ${required.length} fichiers contrôlés, stickers interactifs, audio privé, highlights persistants, masquage et pagination Discover présents.`);
console.log("Contrôle statique uniquement : la connexion Neon, les permissions en production et le build Next.js doivent encore être validés sur le dépôt complet.");
