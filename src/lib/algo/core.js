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
  // Conversations quotidiennes : ces intentions sont traitées avant les sujets techniques.
  { key: "wellbeing", topic: "conversation", patterns: [/^(ca va|ca va et toi)$|comment ca va|comment tu vas|comment vas tu|tu vas bien|comment tu te sens|et toi ca va|ca va toi|ca va comment|bien ou quoi/] },
  { key: "mood_share", topic: "conversation", patterns: [/^(moi )?ca va (bien|pas|mal|moyen|bof)|^(pas (trop )?bien|pas tres bien|pas top|bof|je vais (bien|mal|moyen)|je suis (fatigue|fatiguee|content|contente|triste|stresse|stress e))/] },
  { key: "smalltalk", topic: "conversation", patterns: [/(quoi de neuf|quoi de beau|tu fais quoi|tu racontes quoi|tu es la|t es la|ca dit quoi|tu dors|comment se passe ta journee|comment se passe ta soiree)/] },
  { key: "conversation_open", topic: "conversation", patterns: [/(je veux discuter|j ai envie de discuter|on peut discuter|on peut parler|parlons un peu|discutons|je veux parler|je m ennuie|tenir compagnie)/] },
  { key: "farewell", topic: "conversation", patterns: [/^(au revoir|a bientot|a plus|a toute|a demain|bonne nuit|bonne soiree|bonne journee|je te laisse|je dois y aller|ciao|bye|a la prochaine)(\b|$)/] },
  { key: "laughter", topic: "conversation", patterns: [/^(haha+|hihi+|hehe+|mdr+|ptdr+|lol+|excellent|trop drole)(\b|$)/] },
  { key: "compliment", topic: "conversation", patterns: [/(tu es (genial|geniale|fort|forte|trop fort|incroyable)|bien joue|j aime bien tes reponses|tu geres|bravo algo|bon travail)/] },
  { key: "apology", topic: "conversation", patterns: [/^(desole|desolee|pardon|excuse moi|je m excuse)(\b|$)/] },
  { key: "acknowledgement", topic: "conversation", patterns: [/^(ok|okay|d accord|je vois|compris|exactement|c est ca|tout a fait|ca marche|super|parfait)(\b|$)/] },
  { key: "greeting", topic: "salutations", patterns: [/^(salut|slt|bonjour|bonsoir|coucou|yo|wesh|hey|hello|bjr|bon matin)(\b|[!,. ]|$)/] },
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

function getDialogueContext(history = []) {
  const messages = Array.isArray(history) ? history.slice(-20) : [];
  const lastAssistant = [...messages].reverse().find((item) => item?.role === "assistant" && String(item?.text || "").trim());
  const lastUser = [...messages].reverse().find((item) => item?.role === "user" && String(item?.text || "").trim());
  const topicItem = [...messages].reverse().find((item) => item?.topic && String(item.topic).trim());
  const assistantText = String(lastAssistant?.text || "").trim();
  return {
    messages,
    lastAssistantText: assistantText,
    lastUserText: String(lastUser?.text || "").trim(),
    topic: topicItem?.topic || null,
    userTurnCount: messages.filter((item) => item?.role === "user").length,
    assistantAskedQuestion: /[?？]\s*$/.test(assistantText),
  };
}

export function classifyAlgoIntent(value, history = []) {
  const raw = String(value || "").trim();
  const normalized = normalizeAlgoText(raw);
  if (!normalized && !/[😂🤣😅😆]/u.test(raw)) return { intent: "unknown", topic: null, confidence: 0 };

  const context = getDialogueContext(history);
  if (/[😂🤣😅😆]/u.test(raw) && !normalized) {
    return { intent: "laughter", topic: context.topic || "conversation", confidence: 0.9 };
  }

  // Les réponses très courtes héritent de la question précédente, si elle existe.
  const shortAnswer = /^(oui|ouais|yes|non|nan|no|ok|okay|d accord|je vois|compris|exactement|c est ca|tout a fait|ca marche)$/.test(normalized);
  if (shortAnswer && context.assistantAskedQuestion) {
    return {
      intent: /^(non|nan|no)$/.test(normalized) ? "contextual_no" : "contextual_yes",
      topic: context.topic || "conversation",
      confidence: 0.82,
    };
  }

  const scored = INTENTS.map((entry) => {
    const hits = entry.patterns.reduce((count, pattern) => count + (pattern.test(normalized) ? 1 : 0), 0);
    return { intent: entry.key, topic: entry.topic, score: hits };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score);

  if (scored.length) {
    const best = scored[0];
    const detectedTopic = detectAlgoTopic(normalized);
    return {
      intent: best.intent,
      topic: detectedTopic || best.topic,
      confidence: Math.min(0.98, 0.72 + best.score * 0.1),
    };
  }

  const followUp = /^(et|mais|du coup|ca|cela|c est|pourquoi|comment|et apres|ensuite|toujours|non|oui|pas encore|ca bloque|ca marche pas|elle bloque|il bloque|elle|il|ce|pareil|toujours pareil|lequel|laquelle|combien|ou|quand|pourquoi ca|et maintenant)(\b|$)/.test(normalized)
    || normalized.split(" ").length <= 3 && Boolean(context.topic);
  if (followUp && context.topic) {
    return { intent: "follow_up", topic: context.topic, confidence: 0.68 };
  }

  const detectedTopic = detectAlgoTopic(normalized);
  return { intent: detectedTopic ? "topic_question" : "unknown", topic: detectedTopic || null, confidence: detectedTopic ? 0.48 : 0.16 };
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

function conversationVariant(options, message, history) {
  const context = getDialogueContext(history);
  const seed = `${normalizeAlgoText(message)}:${context.messages.length}:${context.userTurnCount}`;
  return stablePick(options, seed);
}

function conversationalReply(intent, { message, history, profile, personality }) {
  const context = getDialogueContext(history);
  const name = String(profile.displayName || profile.display_name || profile.nickname || "").trim().replace(/^@/, "").slice(0, 40);
  const returning = context.userTurnCount > 0;
  const style = ["friendly", "professional", "playful", "calm"].includes(personality) ? personality : "friendly";

  const choose = (friendly, professional = friendly, playful = friendly, calm = friendly) => {
    const options = style === "professional" ? professional : style === "playful" ? playful : style === "calm" ? calm : friendly;
    return conversationVariant(options, message, history);
  };

  if (intent === "greeting") {
    if (returning) return choose(
      ["Re-salut ! 😄 Je suis là. Qu'est-ce qu'on fait aujourd'hui ?", "Hey, te revoilà ! Tu veux discuter, découvrir quelque chose ou avancer sur SOCIALITY ?", "Yo ! Content de reprendre notre échange. Quoi de neuf ?"],
      ["Bonjour à nouveau. Je suis disponible pour poursuivre notre échange ou t'aider sur SOCIALITY.", "Ravi de te retrouver. Quel sujet souhaites-tu aborder ?"],
      ["Yooo, te revoilà ! 😄 On part sur quoi ?", "Hey ! ALGO est de retour au poste. Qu'est-ce qu'on explore ?"],
      ["Salut, heureux de reprendre la conversation. Que souhaites-tu faire ?", "Bonjour. Je suis prêt à continuer quand tu le souhaites."],
    );
    return choose(
      [name ? `Salut ${name} ! 👋 Bienvenue. Tu veux discuter un peu ou tu as quelque chose en tête ?` : "Salut ! 👋 Bienvenue sur SOCIALITY. Tu veux discuter un peu ou tu as quelque chose en tête ?", "Hey ! Ravi de faire ta connaissance. Qu'est-ce qui t'amène aujourd'hui ?", "Yo ! 😄 Je suis ALGO. On peut parler tranquillement ou explorer SOCIALITY ensemble."],
      [name ? `Bonjour ${name}. Je suis ALGO, l'assistant de SOCIALITY. Comment puis-je t'aider aujourd'hui ?` : "Bonjour ! Je suis ALGO, l'assistant de SOCIALITY. Comment puis-je t'aider aujourd'hui ?", "Bienvenue. Je peux répondre aux questions sur SOCIALITY ou simplement discuter."],
      ["Yooo ! 😎 ALGO est prêt. Tu racontes quoi ?", "Hey ! On démarre tranquille : tu veux parler de quoi ?"],
      ["Salut ! Je suis disponible pour discuter ou t'aider sur SOCIALITY.", "Bonjour. Prends ton temps, on peut commencer par le sujet que tu préfères."],
    );
  }

  if (intent === "wellbeing") return choose(
    ["Ça roule côté ALGO : je suis prêt à discuter et à t'aider 😄 Et toi, comment tu vas ?", "Tout fonctionne ici, merci de demander ! Et de ton côté, la journée se passe comment ?"],
    ["Je suis opérationnel et prêt à vous aider, merci. Et vous, comment allez-vous ?"],
    ["Toujours en ligne et prêt à discuter 😄 Et toi, ça dit quoi ?"],
    ["Je suis disponible et prêt à échanger. Et toi, comment se passe ta journée ?"],
  );

  if (intent === "mood_share") {
    const normalized = normalizeAlgoText(message);
    const negative = /ca va (pas|mal|moyen)|pas tres bien|pas top|je vais mal|fatigue|triste|stresse/.test(normalized);
    if (negative) return choose(
      ["Merci de me le dire. Tu veux m'expliquer ce qui se passe, ou tu préfères qu'on parle d'autre chose pour te changer un peu les idées ?", "Je comprends que ce ne soit pas une journée facile. On peut en parler à ton rythme, sans pression."],
      ["Merci de me l'avoir précisé. Souhaites-tu expliquer ce qui te préoccupe ou préfères-tu passer à un autre sujet ?"],
      ["Aïe, journée compliquée alors. Tu veux en parler un peu, ou on se trouve un sujet plus léger ?"],
      ["Merci de me le dire. On peut prendre les choses doucement. Qu'est-ce qui t'aiderait le plus maintenant : en parler ou penser à autre chose ?"],
    );
    return choose(
      ["Ah, super alors ! 😄 Qu'est-ce qui a rendu ta journée sympa ?", "Tant mieux ! Tu as quelque chose de prévu aujourd'hui ?"],
      ["Ravi de l'apprendre. As-tu un projet ou un sujet dont tu souhaites parler ?"],
      ["Ça fait plaisir à lire ! 😄 Quoi de beau aujourd'hui ?"],
      ["C'est une bonne nouvelle. Tu veux me raconter ce qui se passe de ton côté ?"],
    );
  }

  if (intent === "smalltalk") return choose(
    ["Je suis là, prêt à discuter, répondre à tes questions ou t'aider à explorer SOCIALITY. Et toi, qu'est-ce que tu racontes ?", "Pas de grande nouvelle de mon côté : je suis disponible pour papoter ou t'aider sur un projet. Tu fais quoi de beau ?"],
    ["Je suis disponible pour répondre à tes questions et t'accompagner dans SOCIALITY. Quel sujet souhaites-tu aborder ?"],
    ["Je suis au poste 😄 prêt à papoter ou à donner un coup de main. Et toi, quoi de neuf ?"],
    ["Je suis ici, prêt à échanger tranquillement. Qu'aimerais-tu faire ou raconter ?"],
  );

  if (intent === "conversation_open") return choose(
    ["Bien sûr ! On peut discuter tranquillement. Tu as un sujet en tête ou tu préfères commencer par me raconter ta journée ?", "Avec plaisir. On peut parler de tout ce qui concerne SOCIALITY, de tes idées ou simplement d'un sujet qui t'intéresse."],
    ["Bien sûr. Quel sujet aimerais-tu aborder ? Nous pouvons aussi commencer par une discussion libre."],
    ["Carrément ! 😄 Tu choisis le sujet, ou je t'en propose un ?"],
    ["Bien sûr. Prenons le temps. Qu'est-ce qui te ferait plaisir d'aborder ?"],
  );

  if (intent === "farewell") return choose(
    ["À bientôt ! 👋 Reviens discuter quand tu veux.", "À plus ! Prends soin de toi et bonne suite sur SOCIALITY."],
    ["À bientôt. Merci pour cet échange et bonne continuation."],
    ["Ciaooo ! 👋 À la prochaine sur SOCIALITY !"],
    ["À bientôt. Je serai disponible pour reprendre notre échange."],
  );

  if (intent === "laughter") return choose(
    ["😂 Je prends ça comme un bon moment ! Qu'est-ce qui t'a fait rire ?", "Haha 😄 On dirait que ça t'a amusé !"],
    ["Je vois que cela t'a amusé. Souhaites-tu poursuivre sur ce sujet ?"],
    ["MDR 😂 raconte, qu'est-ce qui est si drôle ?", "Haha, j'avoue que le ton est donné 😂"],
    ["😄 Ça a l'air de t'avoir amusé. Tu veux m'en dire plus ?"],
  );

  if (intent === "compliment") return choose(
    ["Merci ! 😄 Le but, c'est surtout de te rendre service et de rendre SOCIALITY plus agréable à utiliser. On continue ?", "C'est gentil, merci ! Je vais continuer à m'améliorer avec des connaissances fiables et tes retours."],
    ["Merci pour ton retour. Je vais continuer à privilégier des réponses utiles, claires et vérifiables."],
    ["Eh, merci ! 😎 On continue à faire progresser SOCIALITY !"],
    ["Merci, c'est un retour utile. Je vais continuer à améliorer la qualité de mes réponses."],
  );

  if (intent === "apology") return choose(
    ["Pas de souci, tu n'as pas besoin de t'excuser. On reprend tranquillement. 🙂", "Aucun problème ! On peut reprendre où on en était ou changer de sujet."],
    ["Aucun souci. Nous pouvons reprendre la conversation à ton rythme."],
    ["T'inquiète, aucun souci 😄 On reprend !"],
    ["Ce n'est pas grave. Nous pouvons continuer calmement."],
  );

  if (intent === "acknowledgement") {
    if (context.topic && returning) return choose(
      [`D'accord 🙂 Je garde le fil sur ${context.topic}. Tu veux qu'on approfondisse ou qu'on passe à la suite ?`, `Parfait. On peut continuer sur ${context.topic}, ou passer à autre chose si tu préfères.`],
      [`Très bien. Souhaites-tu approfondir ${context.topic} ou aborder un autre point ?`],
      [`Ça marche 😄 On continue sur ${context.topic} ou on change de piste ?`],
      [`D'accord. Nous pouvons poursuivre sur ${context.topic} quand tu veux.`],
    );
    return choose(["Ça marche 🙂 Tu veux qu'on avance sur un sujet précis ?", "D'accord ! Tu as une autre question ou une idée à explorer ?"]);
  }

  if (intent === "contextual_yes") {
    const previous = normalizeAlgoText(context.lastAssistantText);
    if (/raconter|expliquer|detail|developper|tu veux m en parler/.test(previous)) {
      return choose(["Parfait, je t'écoute. Prends ton temps et commence par ce qui te semble le plus important.", "D'accord. Raconte-moi à ton rythme, je vais suivre le fil."]);
    }
    if (/quelle etape|a quelle etape|precise|message d erreur/.test(previous)) {
      return choose(["D'accord. Décris-moi ce que tu vois à cette étape, avec le texte exact affiché si possible.", "Parfait. Dis-moi ce qui se passe juste après cette étape."]);
    }
    return choose(["Parfait, on continue ! Je garde le contexte de notre échange. Quelle partie veux-tu regarder en premier ?", "D'accord 😄 On avance ensemble. Dis-moi ce que tu veux faire ensuite."]);
  }

  if (intent === "contextual_no") return choose(
    ["Pas de souci. On laisse cette piste de côté. Tu préfères essayer une autre approche ou changer de sujet ?", "Aucun problème. On peut faire autrement : qu'est-ce qui te conviendrait le mieux ?"],
    ["Très bien. Nous pouvons abandonner cette piste et examiner une autre approche."],
    ["Ça marche, on change de plan 😄 Tu préfères partir sur quoi ?"],
    ["D'accord. Prenons une autre direction, à ton rythme."],
  );

  return "";
}

export function createAlgoReply({ message, history = [], knowledge = [], profile = {}, personality = "friendly", responseLength = "balanced" } = {}) {
  const raw = String(message || "").trim();
  const classification = classifyAlgoIntent(raw, history);
  const context = getDialogueContext(history);
  const math = classification.intent === "math" ? calculateSafeArithmetic(raw) : null;
  if (math) return { reply: math, ...classification, sources: [], needsClarification: false, dialogueMode: "task" };

  const docs = retrieveAlgoKnowledge(raw, knowledge, responseLength === "detailed" ? 3 : 2);
  let reply = conversationalReply(classification.intent, { message: raw, history, profile, personality });
  let dialogueMode = reply ? "conversation" : "assistance";

  if (!reply && classification.intent === "capabilities") {
    reply = "Je peux discuter avec toi, suivre le sujet récent, répondre aux questions courantes, retrouver des connaissances SOCIALITY, t'aider à diagnostiquer un problème et lancer certaines actions disponibles dans l'application. Mon moteur est procédural : je combine des règles, du contexte et des informations validées, sans appeler un fournisseur IA externe.";
  } else if (!reply && docs.length) {
    reply = composeKnowledgeReply(docs, responseLength);
    if (classification.intent === "follow_up" && classification.topic) {
      reply = `Je garde le contexte : nous parlons toujours de ${classification.topic}.\n\n${reply}`;
    }
    dialogueMode = "knowledge";
  } else if (!reply && classification.intent === "follow_up") {
    reply = `Je garde le fil de notre échange sur ${classification.topic || context.topic || "ce sujet"}. Pour éviter de deviner, précise ce qui vient de se passer ou le résultat que tu attends.`;
    dialogueMode = "follow_up";
  } else if (!reply && DEFAULT_REPLIES[classification.intent]) {
    const variants = DEFAULT_REPLIES[classification.intent];
    reply = conversationVariant(variants, raw, history);
    if (responseLength === "detailed") reply += "\n\nJe peux avancer avec toi étape par étape, en distinguant les éléments confirmés des pistes à vérifier.";
    dialogueMode = "assistance";
  } else if (!reply) {
    if (context.topic && context.userTurnCount > 0 && raw.split(/\s+/).length <= 5) {
      reply = `Je ne suis pas certain d'avoir saisi. Tu parles toujours de ${context.topic}, ou tu souhaites changer de sujet ?`;
      dialogueMode = "follow_up";
    } else {
      reply = DEFAULT_REPLIES.unknown[0];
      const gentle = conversationVariant([
        "Tu peux me le reformuler avec un exemple ? Je préfère vérifier plutôt que deviner.",
        "Je veux être sûr de bien te comprendre. Tu peux préciser ce que tu veux dire ?",
        "Je n'ai pas encore assez de contexte. Qu'aimerais-tu obtenir exactement ?",
      ], raw, history);
      reply = `${reply}\n\n${gentle}`;
      dialogueMode = "clarification";
    }
  }

  if (responseLength === "concise" && reply.includes("\n\n")) reply = reply.split("\n\n")[0];
  if (responseLength === "detailed" && dialogueMode === "conversation" && reply.length < 180 && !/[?？]$/.test(reply)) {
    reply += "\n\nEt toi, qu'est-ce que tu en penses ?";
  }

  return {
    reply,
    intent: classification.intent,
    topic: classification.topic || context.topic || null,
    confidence: classification.confidence,
    sources: docs.map((entry) => ({ key: entry.knowledge_key || entry.key, title: entry.title, category: entry.category })),
    needsClarification: classification.intent === "unknown" || classification.intent === "follow_up",
    dialogueMode,
    contextUsed: Boolean(context.messages.length && (classification.intent === "follow_up" || classification.intent.startsWith("contextual_"))),
  };
}

export const ALGO_CORE_VERSION = "2.0.0-conversational";
