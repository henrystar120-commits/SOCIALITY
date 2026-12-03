import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUILTIN_ALGO_KNOWLEDGE,
  classifyAlgoIntent,
  createAlgoReply,
  normalizeAlgoText,
  retrieveAlgoKnowledge,
} from "../src/lib/algo/core.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFile(path.join(root, relative), "utf8");

assert.equal(normalizeAlgoText("Échec de publication vidéo"), "echec de publication video");
assert.equal(classifyAlgoIntent("Salut ALGO").intent, "greeting");
assert.equal(classifyAlgoIntent("Ma vidéo ne se publie pas").intent, "video_publish");
assert.equal(classifyAlgoIntent("Je n'arrive pas à me connecter").intent, "account_access");
assert.equal(classifyAlgoIntent("Elle bloque encore", [{ role: "assistant", topic: "publication vidéo" }]).intent, "follow_up");
assert.equal(classifyAlgoIntent("Elle bloque encore", [{ role: "assistant", topic: "publication vidéo" }]).topic, "publication vidéo");
assert.equal(createAlgoReply({ message: "12 * 3" }).reply.includes("36"), true);
assert.equal(createAlgoReply({ message: "Explique une chose totalement inconnue" }).needsClarification, true);
const knownVideoAnswer = createAlgoReply({ message: "Comment publier une vidéo ?", knowledge: BUILTIN_ALGO_KNOWLEDGE });
assert.equal(knownVideoAnswer.sources.some((source) => source.key === "publishing-video"), true);
assert.match(knownVideoAnswer.reply, /transfert|stockage|API/i);

const sampleKnowledge = [{
  knowledge_key: "publishing-video",
  title: "Publier une vidéo",
  category: "PUBLICATION",
  content: "Une vidéo est publiée après la confirmation du serveur.",
  keywords: ["vidéo", "transfert", "publication", "publier", "Neon"],
}];
assert.equal(retrieveAlgoKnowledge("Comment publier une vidéo ?", sampleKnowledge).length, 1);
const withSource = createAlgoReply({ message: "Comment publier une vidéo ?", knowledge: sampleKnowledge });
assert.equal(withSource.sources[0].key, "publishing-video");

const [page, chat, preferences, feedback, adminKnowledge, migration, lab] = await Promise.all([
  read("src/app/page.js"),
  read("src/app/api/algo/chat/route.js"),
  read("src/app/api/algo/preferences/route.js"),
  read("src/app/api/algo/feedback/route.js"),
  read("src/app/api/admin/algo/knowledge/route.js"),
  read("migrations/20261203_sociality_algo_core_v44.sql"),
  read("src/app/sociality-algo-lab.jsx"),
]);

assert.match(page, /const rankForYou = \(items\) =>/);
assert.match(page, /algorithmScore/);
assert.match(page, /SocialityAlgoLab/);
assert.match(page, /\/api\/algo\/chat/);
assert.match(chat, /currentUser\(request, client\)/);
assert.match(chat, /ORDER BY created_at DESC/);
assert.match(chat, /ne t'appartient pas/);
assert.match(page, /sociality-algo-v44-tabs/);
assert.match(page, /ALGO Brain/);
assert.match(page, /algoPrefsReady/);
assert.match(page, /submitAlgoFeedback/);
assert.match(preferences, /export async function PATCH/);
assert.match(feedback, /export async function POST/);
assert.match(adminKnowledge, /role === "super_admin"/);
assert.match(adminKnowledge, /active_knowledge/);
assert.match(lab, /Réponses utiles/);
assert.match(lab, /Retours à examiner/);
for (const table of ["sociality_algo_threads", "sociality_algo_messages", "sociality_algo_preferences", "sociality_algo_knowledge", "sociality_algo_feedback"]) {
  assert.ok(migration.includes(`public.${table}`), `Table absente de la migration : ${table}`);
}

const combinedServer = `${chat}\n${preferences}\n${feedback}\n${adminKnowledge}`;
assert.doesNotMatch(combinedServer, /openai|anthropic|generativelanguage\.googleapis/i, "Aucun fournisseur IA externe ne doit être appelé.");

console.log("ALGO CORE V44 CHECK: OK — intentions, contexte, connaissances de secours, mémoire Neon, préférences, retours, lab super-admin, moteur de recommandations conservé et migration contrôlés.");
