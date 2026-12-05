const DEFAULT_QWEN_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
const DEFAULT_QWEN_MODEL = "qwen3.8-flash";

function cleanBaseUrl(rawValue) {
  const value = String(rawValue || DEFAULT_QWEN_BASE_URL).trim().replace(/\/+$/, "");
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const approvedHost = host === "dashscope-intl.aliyuncs.com"
      || host === "dashscope-us.aliyuncs.com"
      || host === "dashscope.aliyuncs.com"
      || host === "cn-hongkong.dashscope.aliyuncs.com"
      || host.endsWith(".maas.aliyuncs.com");
    if (!approvedHost || url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    const path = url.pathname.replace(/\/+$/, "");
    if (!path || path === "/") url.pathname = "/compatible-mode/v1";
    else if (path === "/v1") url.pathname = "/compatible-mode/v1";
    else if (path !== "/compatible-mode/v1") return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function resolveProviderMode() {
  const value = String(process.env.ALGO_PROVIDER || "auto").trim().toLowerCase();
  return ["auto", "qwen", "native", "local"].includes(value) ? value : "invalid";
}

export function getAlgoQwenStatus() {
  const mode = resolveProviderMode();
  const apiKey = String(process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || "").trim();
  const baseUrl = cleanBaseUrl(process.env.QWEN_BASE_URL);
  const model = String(process.env.QWEN_MODEL || DEFAULT_QWEN_MODEL).trim().slice(0, 100);
  const validModel = /^[a-zA-Z0-9._:-]{1,100}$/.test(model);
  const selected = mode === "qwen" || (mode === "auto" && Boolean(apiKey)) || mode === "invalid";
  const configured = mode !== "invalid" && Boolean(apiKey && baseUrl && validModel);

  return {
    selected,
    configured: selected && configured,
    provider: selected ? "qwen" : mode === "native" ? "native" : "local",
    state: mode === "invalid" ? "invalid_provider"
      : selected && !apiKey ? "missing_api_key"
        : selected && !baseUrl ? "invalid_base_url"
          : selected && !validModel ? "invalid_model"
            : selected ? "configured_not_probed"
              : mode === "native" ? "native_configured_or_unavailable" : "local_core",
    model: selected && validModel ? model : null,
    baseUrl: selected && baseUrl ? baseUrl : null,
    // This only reports local configuration. It deliberately does not make a billable test call.
    connectionVerified: false,
    memoriesSharedWithProvider: selected && process.env.ALGO_QWEN_SHARE_APPROVED_MEMORY === "true",
  };
}

function relevantKnowledge(message, knowledge) {
  const lower = String(message || "").toLocaleLowerCase("fr-FR");
  return (Array.isArray(knowledge) ? knowledge : []).map((entry) => {
    const words = Array.isArray(entry.keywords) ? entry.keywords : [];
    const score = words.reduce((sum, word) => sum + (lower.includes(String(word).toLocaleLowerCase("fr-FR")) ? 1 : 0), 0)
      + (lower.includes(String(entry.category || "").toLocaleLowerCase("fr-FR")) ? 1 : 0);
    return { entry, score };
  }).filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ entry }) => ({ title: String(entry.title || "Connaissance SOCIALITY").slice(0, 140), content: String(entry.content || "").slice(0, 1600) }));
}

function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-8).flatMap((item) => {
    const role = item?.role === "assistant" ? "assistant" : item?.role === "user" ? "user" : null;
    const content = String(item?.text || "").trim().slice(0, 2000);
    return role && content ? [{ role, content }] : [];
  });
}

function personalityHint(personality) {
  return ({
    friendly: "Adopte un ton chaleureux, naturel et encourageant, sans familiarité forcée.",
    professional: "Adopte un ton professionnel, structuré et précis.",
    playful: "Adopte un ton vivant et léger, sans perdre en clarté ni en respect.",
    calm: "Adopte un ton calme, posé et rassurant.",
  })[personality] || "Adopte un ton chaleureux et naturel.";
}

function responseLengthHint(responseLength) {
  return ({
    concise: "Réponds brièvement, en allant directement à l'essentiel.",
    balanced: "Donne une réponse équilibrée, claire et suffisamment expliquée.",
    detailed: "Donne une réponse détaillée, organisée et pédagogique sans répétitions inutiles.",
  })[responseLength] || "Donne une réponse équilibrée.";
}

function extractText(content) {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content.map((part) => typeof part?.text === "string" ? part.text : "").join("\n").trim();
  }
  return "";
}

export async function generateWithQwen({ message, history, knowledge, memories, personality, responseLength }) {
  const status = getAlgoQwenStatus();
  if (!status.selected) return { configured: false, generated: null };
  if (!status.configured) {
    const error = new Error(status.state === "missing_api_key"
      ? "Configure QWEN_API_KEY côté serveur pour activer Qwen."
      : "La configuration du fournisseur Qwen est invalide.");
    error.code = status.state === "missing_api_key" ? "ALGO_QWEN_API_KEY_MISSING" : "ALGO_QWEN_CONFIGURATION_INVALID";
    throw error;
  }

  const apiKey = String(process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || "").trim();
  const baseUrl = status.baseUrl;
  const model = status.model;
  const context = relevantKnowledge(message, knowledge);
  const shareMemories = process.env.ALGO_QWEN_SHARE_APPROVED_MEMORY === "true";
  const memoryContext = shareMemories && Array.isArray(memories)
    ? memories.slice(0, 8).map((item) => String(item || "").slice(0, 500)).filter(Boolean)
    : [];

  const systemContent = [
    "Tu es ALGO, l'assistant officiel de SOCIALITY, produit de F&T INDUSTRY.",
    "Tu aides à comprendre SOCIALITY, réfléchir, apprendre, organiser des idées et discuter naturellement.",
    "Réponds en français par défaut et adapte-toi à la langue utilisée par la personne.",
    "Tu ne prétends jamais avoir exécuté une action dans SOCIALITY, consulté un compte, supprimé un contenu ou modifié un réglage si une API ne t'a pas confirmé cette action.",
    "Ne fabrique jamais des données, statistiques, tarifs, politiques, fonctionnalités ou sources. Signale clairement ce qui n'est pas disponible.",
    "Les connaissances fournies ci-dessous sont le contexte approuvé de SOCIALITY. Si elles contredisent une supposition, privilégie le contexte et indique toute incertitude.",
    "Protège la vie privée : ne demande pas de mot de passe, code secret, clé API ou donnée personnelle sensible.",
    "Reste adapté à un public adolescent : pas de contenu sexuel explicite, pas d'aide au suicide ou à l'automutilation, pas d'instructions pour des activités dangereuses ou violentes.",
    personalityHint(personality),
    responseLengthHint(responseLength),
    context.length ? `CONNAISSANCES SOCIALITY\n${context.map((item) => `- ${item.title}: ${item.content}`).join("\n")}` : "Aucune connaissance officielle spécifique n'a été retrouvée pour cette question.",
    memoryContext.length ? `SOUVENIRS EXPRESSÉMENT AUTORISÉS POUR LE FOURNISSEUR EXTERNE\n${memoryContext.map((item) => `- ${item}`).join("\n")}` : "Ne transmets ni n'invente aucun souvenir personnel de l'utilisateur.",
  ].join("\n\n");

  const messages = [
    { role: "system", content: systemContent },
    ...cleanHistory(history),
    { role: "user", content: String(message).slice(0, 4000) },
  ];

  let response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        temperature: 0.65,
        max_tokens: responseLength === "detailed" ? 700 : responseLength === "concise" ? 220 : 420,
      }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
      redirect: "error",
    });
  } catch (cause) {
    const error = new Error(cause?.name === "TimeoutError" ? "Le service Qwen a dépassé le délai de réponse." : "Le service Qwen est momentanément inaccessible.");
    error.code = cause?.name === "TimeoutError" ? "ALGO_QWEN_TIMEOUT" : "ALGO_QWEN_NETWORK_ERROR";
    throw error;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = response.status === 401 || response.status === 403 ? "ALGO_QWEN_AUTH_ERROR"
      : response.status === 429 ? "ALGO_QWEN_RATE_LIMIT"
        : response.status >= 500 ? "ALGO_QWEN_PROVIDER_ERROR" : "ALGO_QWEN_REQUEST_REJECTED";
    const error = new Error(code === "ALGO_QWEN_AUTH_ERROR"
      ? "Qwen a refusé la clé API. Vérifie la clé et sa région dans la configuration serveur."
      : code === "ALGO_QWEN_RATE_LIMIT" ? "La limite temporaire du fournisseur Qwen est atteinte. Réessaie plus tard."
        : "Le fournisseur Qwen n'a pas accepté la demande.");
    error.code = code;
    error.status = response.status;
    throw error;
  }

  const reply = extractText(data?.choices?.[0]?.message?.content);
  if (!reply) {
    const error = new Error("Qwen a renvoyé une réponse vide.");
    error.code = "ALGO_QWEN_EMPTY_RESPONSE";
    throw error;
  }

  const usage = data?.usage || {};
  return {
    configured: true,
    generated: {
      reply: reply.slice(0, 6000),
      intent: "qwen_neural_generation",
      confidence: null,
      topic: null,
      sources: context.map((item) => item.title).slice(0, 3),
      needsClarification: false,
      contextUsed: context.length > 0 || memoryContext.length > 0,
      engineMode: "qwen_cloud",
      modelVersion: String(data?.model || model).slice(0, 100),
      tokensGenerated: Number(usage?.completion_tokens || 0),
    },
  };
}
