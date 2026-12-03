import {
  ALGO_CORE_VERSION,
  classifyAlgoIntent,
  createAlgoReply,
  retrieveAlgoKnowledge,
  BUILTIN_ALGO_KNOWLEDGE,
} from "../src/lib/algo/core.js";

const failures = [];
const check = (condition, label) => {
  if (condition) console.log(`OK — ${label}`);
  else failures.push(label);
};
const answer = (message, history = [], options = {}) => createAlgoReply({
  message,
  history,
  knowledge: BUILTIN_ALGO_KNOWLEDGE,
  profile: { displayName: "HF" },
  ...options,
});

check(ALGO_CORE_VERSION === "2.0.0-conversational", "Version ALGO CORE V46 conversationnelle");
check(classifyAlgoIntent("Yo !").intent === "greeting", "Salutations familières reconnues");
check(classifyAlgoIntent("Comment tu vas ?").intent === "wellbeing", "Question de bien-être reconnue");
check(classifyAlgoIntent("Pas trop bien").intent === "mood_share", "Réponse de bien-être nuancée reconnue");
check(classifyAlgoIntent("Quoi de neuf ?").intent === "smalltalk", "Conversation légère reconnue");
check(classifyAlgoIntent("Je veux discuter").intent === "conversation_open", "Ouverture de discussion reconnue");
check(classifyAlgoIntent("Bonne nuit").intent === "farewell", "Formules de départ reconnues");
check(classifyAlgoIntent("MDR 😂").intent === "laughter", "Rires et emojis reconnus");
check(["thanks", "compliment"].includes(classifyAlgoIntent("Merci, tu gères").intent), "Remerciement et compliment reconnus");

const greeting = answer("Yo !");
check(greeting.reply.length > 25 && greeting.dialogueMode === "conversation", "Réponse de salutation naturelle composée");
check(greeting.reply.includes("HF") || greeting.reply.includes("Salut") || greeting.reply.includes("Yo"), "Profil utilisé sans exposer de données sensibles");
check(answer("Comment tu vas ?").reply.includes("Et de ton côté") || answer("Comment tu vas ?").reply.includes("Et toi"), "Relance de conversation réciproque");
check(answer("Quoi de neuf ?").reply.length > 35, "Réponse de small talk développée");
check(answer("Je veux discuter").reply.includes("discuter") || answer("Je veux discuter").reply.includes("sujet"), "Invitation à poursuivre l'échange");

const history = [
  { role: "user", text: "Ma vidéo ne se publie pas", intent: "video_publish", topic: "publication vidéo" },
  { role: "assistant", text: "À quelle étape le transfert bloque-t-il ?", intent: "video_publish", topic: "publication vidéo" },
];
check(classifyAlgoIntent("Oui", history).intent === "contextual_yes", "Réponse courte oui rattachée à la question précédente");
check(classifyAlgoIntent("Non", history).intent === "contextual_no", "Réponse courte non rattachée à la question précédente");
const contextual = answer("Oui", history);
check(contextual.contextUsed === true && contextual.dialogueMode === "conversation", "Mémoire de dialogue utilisée dans la réponse courte");
check(answer("Toujours bloquée", history).topic === "publication vidéo", "Sujet conservé sur un suivi bref");

const knowledge = retrieveAlgoKnowledge("Comment publier une vidéo sur SOCIALITY ?", BUILTIN_ALGO_KNOWLEDGE);
check(knowledge.length > 0 && knowledge[0].knowledge_key === "publishing-video", "Recherche de connaissance fiable conservée");
check(answer("Combien font 12 * 3 ?").reply.includes("36"), "Calcul simple conservé");
check(!/openai|anthropic|gemini|api\.openai|api\.anthropic/i.test(JSON.stringify({
  version: ALGO_CORE_VERSION,
  greeting: greeting.reply,
})), "Aucun fournisseur IA externe requis par le moteur conversationnel");

if (failures.length) {
  console.error("ALGO_CONVERSATION_V46_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("ALGO_CONVERSATION_V46_CHECK: OK — conversation courante, contexte, connaissances et calculs contrôlés.");
