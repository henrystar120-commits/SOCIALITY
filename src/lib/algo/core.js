/**
 * ALGO CORE — moteur procédural propriétaire de SOCIALITY.
 *
 * Ce moteur n'est pas un modèle génératif : il classe les intentions, retrouve
 * des connaissances validées, exploite le contexte récent et compose des
 * réponses à partir de règles explicables. Il ne prétend pas connaître ce qui
 * n'est pas dans sa base.
 */

const STOP_WORDS = new Set([
  "alors", "avec", "dans", "depuis", "des", "donc", "elle", "elles", "est", "faire",
  "fait", "fois", "ici", "ils", "mais", "meme", "mes", "mon", "moi", "nous", "notre",
  "pour", "par", "pas", "que", "qui", "quoi", "sur", "sous", "tes", "ton", "tous",
  "tout", "une", "vous", "votre", "aux", "cet", "cette", "ceux", "celles", "comme",
  "plus", "moins", "tres", "trop", "bien", "cela", "ca", "cest", "etre", "avoir",
  "comment", "pourquoi", "quand", "quoi", "quel", "quelle", "quels", "quelles",
]);

const TOPIC_ALIASES = [
  { topic: "publication vidéo", words: ["video", "videos", "reel", "reels", "mp4", "webm", "publier", "publication", "poster"] },
  { topic: "profil", words: ["profil", "avatar", "photo de profil", "biographie", "banniere", "pseudo"] },
  { topic: "messagerie", words: ["message", "messagerie", "discussion", "conversation", "chat"] },
  { topic: "recommandations", words: ["recommandation", "fil", "interets", "interet", "decouvrir", "algorithme"] },
  { topic: "sécurité", words: ["securite", "confidentialite", "mot de passe", "connexion", "compte"] },
  { topic: "stories", words: ["story", "stories", "stories", "storys"] },
  { topic: "personnalisation", words: ["theme", "fond", "arriere plan", "couleur", "personnalisation"] },
  { topic: "développement", words: ["code", "bug", "erreur", "api", "backend", "frontend", "github", "vercel", "neon"] },
  { topic: "études", words: ["cours", "devoir", "revision", "exercice", "math", "mathematiques"] },
];

export const BUILTIN_ALGO_KNOWLEDGE = [
  {
    knowledge_key: "sociality-overview",
    title: "SOCIALITY : présentation générale",
    category: "SOCIALITY",
    content: "SOCIALITY est le réseau social de l’écosystème F&T. Les espaces principaux comprennent le fil d’actualité, Découvrir, les Réels, les profils et la messagerie. Les fonctions peuvent évoluer selon la version déployée et les droits du compte.",
    keywords: ["sociality", "réseau social", "accueil", "découvrir", "réels", "profil", "messagerie"],
  },
  {
    knowledge_key: "publishing-video",
    title: "Publier une vidéo",
    category: "PUBLICATION",
    content: "Une vidéo est réellement publiée après la fin du transfert vers le stockage configuré et la confirmation positive de l’API. Un aperçu local ou un export du Video Studio ne signifie pas que la vidéo est publiée. Si l’envoi échoue, relève l’étape et le message d’erreur exact, sans partager de secret ni de jeton.",
    keywords: ["vidéo", "video", "publier", "publication", "réel", "reel", "mp4", "webm", "stockage", "neon", "transfert"],
  },
  {
    knowledge_key: "publishing-photo",
    title: "Publier une photo",
    category: "PUBLICATION",
    content: "Pour publier une photo, sélectionne le fichier dans le compositeur, ajoute éventuellement un texte ou des hashtags, choisis l’audience et confirme. Le média est publié lorsque le serveur a confirmé son enregistrement et renvoyé une publication accessible.",
    keywords: ["photo", "image", "publier", "publication", "compositeur", "audience"],
  },
  {
    knowledge_key: "reels-playback",
    title: "Réels : lecture et affichage",
    category: "VIDEO",
    content: "Les Réels sont des vidéos courtes affichées dans un espace de lecture adapté. Selon l’interface, le lecteur propose lecture, pause, son, progression et plein écran. Si une vidéo ne s’affiche pas, vérifie d’abord que sa publication est présente dans le fil et que son URL média répond.",
    keywords: ["réels", "reels", "vidéo", "lecteur", "lecture", "son", "plein écran"],
  },
  {
    knowledge_key: "profile-management",
    title: "Profil : photo et informations",
    category: "PROFIL",
    content: "Le profil regroupe le nom affiché, le pseudo, la biographie et les médias de profil. Après une modification, vérifie l’aperçu puis actualise la page pour confirmer que les informations et médias sont conservés côté serveur.",
    keywords: ["profil", "avatar", "photo de profil", "bannière", "bio", "pseudo"],
  },
  {
    knowledge_key: "recommendation-controls",
    title: "Personnaliser les recommandations",
    category: "ALGO",
    content: "Le classement des recommandations SOCIALITY utilise notamment les centres d’intérêt choisis, les comptes suivis, certaines interactions, la fraîcheur et la diversité des créateurs. Tu peux réduire certains sujets ou choisir un ordre chronologique. Les préférences ne doivent pas servir à inférer des attributs sensibles.",
    keywords: ["recommandation", "algorithme", "fil", "pour toi", "centres d’intérêt", "personnalisation", "chronologique"],
  },
  {
    knowledge_key: "messaging-basics",
    title: "Messagerie et conversations",
    category: "MESSAGERIE",
    content: "La messagerie SOCIALITY distingue les conversations et leurs messages. Pour diagnostiquer un problème, précise si la conversation ne s’ouvre pas, si l’envoi échoue ou si les nouveaux messages n’apparaissent pas. Ne partage pas les messages privés d’autres personnes.",
    keywords: ["message", "messagerie", "conversation", "chat", "envoyer", "réception"],
  },
  {
    knowledge_key: "account-security",
    title: "Sécurité du compte",
    category: "SÉCURITÉ",
    content: "Ne partage jamais ton mot de passe, tes codes de connexion, tes cookies de session ou les clés d’environnement. Les rôles administratifs et les badges sont attribués côté serveur et ne doivent pas être modifiables depuis l’inscription publique.",
    keywords: ["sécurité", "confidentialité", "mot de passe", "connexion", "session", "administrateur", "badge", "rôle"],
  },
];

const INTENTS = [
  { key: "greeting", topic: "salutations", patterns: [/^(salut|slt|bonjour|bonsoir|coucou|yo|hey|hello|bjr|bon matin)(\b|[!,. ]|$)/] },
  { key: "thanks", topic: "remerciements", patterns: [/(merci|thanks|je te remercie|c est gentil|super merci|parfait merci)/] },
  { key: "capabilities", topic: "capacités d ALGO", patterns: [/(qui es tu|qui es tu|que peux tu faire|tes capacites|comment tu fonctionnes|comment fonctionne algo|comment tu marches)/] },
  { key: "math", topic: "calcul", patterns: [/(combien font|calcule|calculer|resous|fais le calcul|\d\s*[+*/×÷-]\s*\d)/] },
  { key: "video_publish", topic: "publication vidéo", patterns: [/(publier|publie|publiee|publication|poster|envoi|envoyer|bloque|bloquee|erreur|echoue|echec|refuse).{0,60}(video|reel|media)|(video|reel|media).{0,60}(publier|publie|publiee|publication|poster|bloque|erreur|envoyer|echoue|echec|refuse|marche pas)/] },
  { key: "video_create", topic: "création vidéo", patterns: [/(creer|monter|montage|editer|exporter).{0,40}(video|reel)|(video|reel).{0,40}(creer|montage|editer|exporter)/] },
  { key: "account_access", topic: "accès au compte", patterns: [/(connexion|connecter|connecte|mot de passe|identifiant|code de verification|compte inaccessible|impossible de me connecter)/] },
  { key: "profile", topic: "profil", patterns: [/(profil|avatar|photo de profil|banniere|biographie|pseudo)/] },
  { key: "stories", topic: "stories", patterns: [/(story|stories|storys|story)/] },
  { key: "messaging", topic: "messagerie", patterns: [/(message|messagerie|discussion privee|conversation|chat)/] },
  { key: "privacy", topic: "confidentialité", patterns: [/(confidentialite|prive|public|qui peut voir|bloquer|bloque un compte|securite|donnees personnelles)/] },
  { key: "recommendations", topic: "recommandations", patterns: [/(recommandation|fil d actualite|pour toi|mes centres d interet|mes interets|personnalise|chronologique|pourquoi ce contenu)/] },
  { key: "discover", topic: "découverte", patterns: [/(decouvrir|recherche|chercher|trouver|hashtag|createur|communaute|tendance)/] },
  { key: "coding", topic: "développement", patterns: [/(code|javascript|typescript|react|next js|node|npm|powershell|github|vercel|neon|api|backend|frontend|bug|erreur technique|terminal)/] },
  { key: "study", topic: "études", patterns: [/(devoir|revision|ecole|cours|exercice|maths?|francais|anglais|svt|histoire|geographie|controle|ds\b)/] },
  { key: "writing", topic: "rédaction", patterns: [/(redige|ecris|corrige|reformule|message a envoyer|mail|email|lettre|legende|caption|discours)/] },
  { key: "planning", topic: "organisation", patterns: [/(organise|organisation|planning|planifie|emploi du temps|routine|priorite|objectif|liste de taches)/] },
  { key: "motivation", topic: "motivation", patterns: [/(decourage|fatigue|j abandonne|je n y arrive pas|difficile|stress|motivation|confiance)/] },
  { key: "help", topic: "aide", patterns: [/(aide moi|besoin d aide|peux tu m aider|tu peux m aider|je ne comprends pas|je comprends pas|comment faire|ca ne marche pas)/] },
];

const DEFAULT_REPLIES = {
  greeting: ["Salut ! Je suis ALGO, l'assistant procédural de SOCIALITY. Tu peux me parler naturellement : je vais identifier ta demande et m'appuyer sur les connaissances disponibles."],
  thanks: ["Avec plaisir ! Je garde le fil de notre échange. Tu peux me dire ce que tu veux faire ensuite."],
  capabilities: ["Je peux comprendre des intentions courantes, retrouver les guides de SOCIALITY, garder le contexte récent, aider à utiliser les fonctions du réseau et expliquer mes limites. Mon moteur repose sur des règles et une base de connaissances, pas sur un modèle génératif externe."],
  video_publish: ["On va isoler le blocage sans supposer que la vidéo est publiée. Le parcours comporte quatre étapes : sélection du fichier, transfert vers Neon Object Storage, confirmation de l'API de publication, puis récupération dans le fil. À quelle étape cela bloque-t-il : avant l'envoi, pendant le transfert, après le bouton Publier ou lorsque tu reviens dans l'accueil ?"],
  video_create: ["La création et la publication sont deux étapes différentes. Le studio prépare le fichier ; le flux de publication doit ensuite l'envoyer au serveur, vérifier le stockage et enregistrer la publication."],
  account_access: ["Pour un souci de connexion, vérifie que tu utilises le bon identifiant et passe uniquement par l'écran officiel de connexion SOCIALITY. Ne partage jamais ton mot de passe, un code de vérification ou un cookie de session. Dis-moi à quel moment le blocage apparaît : identifiant, mot de passe, validation ou retour vers l'accueil."],
  profile: ["Pour une modification de profil, vérifie d'abord si tu changes l'avatar, la bannière, la biographie ou le pseudo : ces éléments peuvent avoir des règles de stockage et de validation différentes."],
  stories: ["Les stories sont des contenus temporaires. Pour diagnostiquer un problème, précise si le blocage apparaît à l'import, à la publication ou pendant la lecture."],
  messaging: ["Pour la messagerie, je peux t'aider à distinguer un problème de conversation, d'envoi, de réception ou de notification. Ne partage pas le contenu privé d'une autre personne."],
  privacy: ["Pour la confidentialité, privilégie les réglages intégrés au compte et vérifie toujours l'audience choisie avant de publier. Je ne te demanderai jamais ton mot de passe ni tes codes de connexion."],
  recommendations: ["Le moteur de recommandations de SOCIALITY peut équilibrer tes centres d'intérêt, les comptes suivis, la fraîcheur et la diversité. Tu gardes la possibilité de réduire un sujet ou de choisir un fil chronologique."],
  discover: ["L'espace Découvrir sert à parcourir les contenus publics et les créateurs. Une recherche précise fonctionne mieux avec un sujet, un hashtag ou un nom de compte."],
  coding: ["Je peux t'aider à raisonner sur un problème de développement et à lire un diagnostic. Pour éviter une fausse piste, donne le message d'erreur exact et l'étape où il apparaît, sans inclure de secret."],
  study: ["On peut travailler la notion étape par étape : comprendre la règle, regarder un exemple, puis s'entraîner. Envoie l'énoncé exact ou le passage du cours qui te bloque."],
  writing: ["Je peux organiser, corriger ou reformuler un texte tout en conservant son intention. Indique simplement le destinataire et le ton souhaité, ou colle ton brouillon."],
  planning: ["Pour construire un planning utile, il faut partir du temps réellement disponible, des échéances et de deux ou trois priorités. On évite de remplir chaque minute."],
  motivation: ["On peut réduire ce qui te paraît difficile à une première étape réaliste. Une difficulté ne définit pas tes capacités ; elle aide surtout à voir ce qu'il faut clarifier."],
  help: ["D'accord. Décris le résultat que tu souhaites obtenir et ce qui se passe actuellement. Je commencerai par la partie qui bloque."],
  unknown: ["Je ne dispose pas encore d'assez d'éléments fiables pour répondre correctement. Peux-tu préciser ce que tu veux obtenir ou donner un exemple concret ?"],
};

export function normalizeAlgoText(value) {
  return String(value || "")
    .toLocaleLowerCase("fr-FR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, " ")
    .replace(/[^\p{L}\p{N}@#/+*×÷.-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeAlgoText(value) {
  return normalizeAlgoText(value)
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

export function detectAlgoTopic(value) {
  const normalized = normalizeAlgoText(value);
  return TOPIC_ALIASES.find((entry) => entry.words.some((word) => normalized.includes(normalizeAlgoText(word))))?.topic || null;
}

export function classifyAlgoIntent(value, history = []) {
  const normalized = normalizeAlgoText(value);
  if (!normalized) return { intent: "unknown", topic: null, confidence: 0 };
  const scored = INTENTS.map((entry) => {
    const hits = entry.patterns.reduce((count, pattern) => count + (pattern.test(normalized) ? 1 : 0), 0);
    return { intent: entry.key, topic: entry.topic, score: hits };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score);

  if (scored.length) {
    const best = scored[0];
    return { intent: best.intent, topic: detectAlgoTopic(normalized) || best.topic, confidence: Math.min(0.98, 0.64 + best.score * 0.12) };
  }

  const followUp = /^(et|mais|du coup|ca|cela|c est|pourquoi|comment|et apres|ensuite|toujours|non|oui|pas encore|ca bloque|ca marche pas|elle bloque|il bloque|elle|il|ce|c est pareil|toujours pareil)(\b|$)/.test(normalized);
  if (followUp && Array.isArray(history)) {
    const previous = [...history].reverse().find((item) => item?.topic || item?.intent);
    if (previous) return { intent: "follow_up", topic: previous.topic || previous.intent, confidence: 0.56 };
  }

  const detectedTopic = detectAlgoTopic(normalized);
  return { intent: detectedTopic ? "topic_question" : "unknown", topic: detectedTopic, confidence: detectedTopic ? 0.42 : 0.12 };
}

export function retrieveAlgoKnowledge(query, knowledge = [], limit = 3) {
  const queryTokens = new Set(tokenizeAlgoText(query));
  if (!queryTokens.size || !Array.isArray(knowledge)) return [];
  return knowledge.map((entry) => {
    const titleTokens = tokenizeAlgoText(entry.title);
    const contentTokens = tokenizeAlgoText(entry.content);
    const keywordTokens = tokenizeAlgoText(Array.isArray(entry.keywords) ? entry.keywords.join(" ") : entry.keywords);
    let score = 0;
    for (const token of queryTokens) {
      if (titleTokens.includes(token)) score += 3;
      if (keywordTokens.includes(token)) score += 2.2;
      if (contentTokens.includes(token)) score += 0.45;
    }
    const normalizedQuery = normalizeAlgoText(query);
    const phrases = [entry.title, ...(Array.isArray(entry.keywords) ? entry.keywords : [])]
      .map(normalizeAlgoText).filter(Boolean);
    if (phrases.some((phrase) => phrase.length > 4 && normalizedQuery.includes(phrase))) score += 4;
    return { ...entry, score };
  }).filter((entry) => entry.score >= 1.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function stablePick(items, seed) {
  if (!items.length) return "";
  let hash = 2166136261;
  const input = String(seed || "algo");
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return items[(hash >>> 0) % items.length];
}

function calculateSafeArithmetic(raw) {
  const normalized = normalizeAlgoText(raw)
    .replace(/^(algo )?(combien font|calcule|calculer|fais le calcul de) /, "")
    .replace(/[?=]$/, "")
    .trim();
  const match = normalized.match(/^(-?\d+(?:[.,]\d+)?)\s*([+\-*/×÷])\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!match) return null;
  const left = Number(match[1].replace(",", "."));
  const right = Number(match[3].replace(",", "."));
  const operator = match[2];
  let result;
  if (operator === "+") result = left + right;
  else if (operator === "-") result = left - right;
  else if (["*", "×"].includes(operator)) result = left * right;
  else {
    if (right === 0) return "La division par zéro n'est pas définie.";
    result = left / right;
  }
  if (!Number.isFinite(result)) return null;
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 8 }).format(left)} ${operator} ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 8 }).format(right)} = ${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 8 }).format(result)}.`;
}

function composeKnowledgeReply(knowledge, style) {
  const primary = knowledge[0];
  if (!primary) return "";
  const body = String(primary.content || "").trim();
  const detail = knowledge.length > 1 && style === "detailed"
    ? `\n\nÀ rapprocher aussi : ${knowledge.slice(1).map((item) => item.title).join(" · ")}.`
    : "";
  const preface = style === "concise" ? "Voici ce que je peux confirmer :\n" : "J'ai retrouvé une information dans ma base SOCIALITY :\n";
  return `${preface}${body}${detail}`;
}

export function createAlgoReply({ message, history = [], knowledge = [], profile = {}, personality = "friendly", responseLength = "balanced" } = {}) {
  const raw = String(message || "").trim();
  const classification = classifyAlgoIntent(raw, history);
  const math = classification.intent === "math" ? calculateSafeArithmetic(raw) : null;
  if (math) return { reply: math, ...classification, sources: [], needsClarification: false };

  const docs = retrieveAlgoKnowledge(raw, knowledge, responseLength === "detailed" ? 3 : 2);
  const knownIntent = DEFAULT_REPLIES[classification.intent];
  const name = String(profile.displayName || profile.display_name || "").trim().slice(0, 40);
  const stylePrefix = personality === "professional" ? "Bonjour. " : personality === "playful" ? "Hey ! " : personality === "calm" ? "D'accord. " : "";
  let reply = "";

  if (classification.intent === "greeting") {
    reply = name ? `Salut ${name} ! Je suis ALGO, ton assistant SOCIALITY. Que souhaites-tu faire aujourd'hui ?` : DEFAULT_REPLIES.greeting[0];
  } else if (classification.intent === "thanks") {
    reply = DEFAULT_REPLIES.thanks[0];
  } else if (classification.intent === "capabilities") {
    reply = DEFAULT_REPLIES.capabilities[0];
  } else if (docs.length) {
    reply = composeKnowledgeReply(docs, responseLength);
    if (classification.intent === "follow_up" && classification.topic) {
      reply = `Je garde le contexte : nous parlons toujours de ${classification.topic}.\n\n${reply}`;
    }
  } else if (classification.intent === "follow_up") {
    reply = `Je garde le contexte de notre échange sur ${classification.topic}. Pour éviter de deviner, précise ce qui vient de se passer ou le résultat que tu attends.`;
  } else if (knownIntent) {
    reply = knownIntent[0];
    if (responseLength === "detailed") reply += "\n\nJe peux avancer avec toi étape par étape, en distinguant les éléments confirmés des pistes à vérifier.";
  } else {
    reply = DEFAULT_REPLIES.unknown[0];
  }

  if (stylePrefix && classification.intent !== "greeting" && classification.intent !== "thanks") reply = `${stylePrefix}${reply}`;
  if (responseLength === "concise") reply = reply.split("\n\n")[0];

  return {
    reply,
    intent: classification.intent,
    topic: classification.topic,
    confidence: classification.confidence,
    sources: docs.map((entry) => ({ key: entry.knowledge_key || entry.key, title: entry.title, category: entry.category })),
    needsClarification: classification.intent === "unknown" || classification.intent === "follow_up",
  };
}

export const ALGO_CORE_VERSION = "1.0.0-procedural";
