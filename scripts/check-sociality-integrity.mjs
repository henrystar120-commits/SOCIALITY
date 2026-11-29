import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFile(path.join(root, relative), "utf8");
const failures = [];

const page = await read("src/app/page.js");
const globalCss = await read("src/app/globals.css");
const dbHelper = await read("src/lib/server/sociality.js");
const postsApi = await read("src/app/api/posts/route.js");
const storiesApi = await read("src/app/api/stories/route.js");
const messagesApi = await read("src/app/api/conversations/[id]/messages/route.js");
const logoutApi = await read("src/app/api/auth/logout/route.js");
const reactionsApi = await read("src/app/api/posts/[id]/reaction/route.js");
const followsApi = await read("src/app/api/follows/route.js");
const conversationsApi = await read("src/app/api/conversations/route.js");

// Public feed and stories must originate from PostgreSQL, never from seeded samples.
if (!/const\s+initialPosts\s*=\s*\[\s*\]\s*;/.test(page)) failures.push("Le flux initial contient des publications de démonstration.");
if (!/const\s+initialStories\s*=\s*\[\s*\]\s*;/.test(page)) failures.push("Les stories initiales contiennent des données de démonstration.");
if (!page.includes('socialityRequest("/api/posts", { method: "GET" })')) failures.push("Le fil ne charge plus les publications depuis l'API.");
if (!page.includes('socialityRequest("/api/stories", { method: "GET" })')) failures.push("Les stories ne sont plus chargées depuis l'API.");
if (!page.includes('socialityRequest("/api/auth/logout", { method: "POST", body: {} })')) failures.push("La déconnexion serveur n'est pas appelée depuis l'interface.");

// Keep server execution compatible with Vercel Node.js and Neon PostgreSQL.
if (/cloudflare:workers|HYPERDRIVE_CONNECTION_STRING/.test(dbHelper)) failures.push("Le helper PostgreSQL référence encore Cloudflare/Hyperdrive.");
if (!/process\.env\.DATABASE_URL/.test(dbHelper)) failures.push("DATABASE_URL n'est pas pris en charge par le helper Neon.");
if (/from\s+["']cloudflare:workers["']/.test(postsApi + storiesApi + messagesApi + logoutApi)) failures.push("Une route API active importe encore cloudflare:workers.");

// Hot API handlers must not run schema DDL on each request.
for (const [name, source] of [["réactions", reactionsApi], ["abonnements", followsApi], ["conversations", conversationsApi]]) {
  if (/\bCREATE\s+(?:UNIQUE\s+)?(?:INDEX|TABLE)\b/i.test(source)) failures.push(`La route ${name} exécute du DDL à chaud.`);
}
if (!/pg_advisory_xact_lock/.test(reactionsApi)) failures.push("Les réactions ne sérialisent pas les doubles clics concurrents.");
if (!/pg_advisory_xact_lock/.test(followsApi)) failures.push("Les abonnements ne sont pas protégés contre les écritures concurrentes.");
if (!/pg_advisory_xact_lock/.test(conversationsApi)) failures.push("La création de conversations directes peut produire des doublons concurrents.");
if (!/sociality_conversation_members/.test(messagesApi)) failures.push("Les messages ne vérifient pas l'appartenance à la conversation.");
if (!/\.\/sociality-v24\.css/.test(globalCss)) failures.push("La feuille responsive et monochrome V24 n'est pas importée.");

if (failures.length) {
  console.error("SOCIALITY_INTEGRITY_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("SOCIALITY_INTEGRITY_CHECK: OK — flux sans faux contenus, API PostgreSQL, déconnexion, permissions de messagerie, concurrence et styles V24 contrôlés.");
