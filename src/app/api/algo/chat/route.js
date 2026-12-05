import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { createAlgoReply, classifyAlgoIntent, BUILTIN_ALGO_KNOWLEDGE, ALGO_CORE_VERSION } from "../../../../lib/algo/core.js";
import { generateWithQwen, getAlgoQwenStatus } from "../../../../lib/algo/qwen-provider.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function cleanResults(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).map((item) => ({
    id: String(item?.id || "").slice(0, 120),
    kind: String(item?.kind || "Contenu").slice(0, 40),
    title: String(item?.title || "Résultat").slice(0, 160),
    subtitle: String(item?.subtitle || "").slice(0, 240),
    target: String(item?.target || "post").slice(0, 40),
    query: String(item?.query || "").slice(0, 180),
  })).filter((item) => item.id);
}

function toMessage(row) {
  const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  return {
    id: String(row.id),
    role: row.role,
    text: row.content,
    intent: row.intent || null,
    confidence: row.confidence === null ? null : Number(row.confidence),
    topic: metadata.topic || null,
    sources: Array.isArray(metadata.sources) ? metadata.sources : [],
    results: Array.isArray(metadata.results) ? cleanResults(metadata.results) : [],
    dialogueMode: metadata.dialogueMode || null,
    contextUsed: metadata.contextUsed === true,
    engineMode: metadata.engineMode || 'legacy_fallback',
    modelVersion: metadata.modelVersion || null,
    createdAt: row.created_at,
  };
}

function isPrivateInferenceUrl(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return false;
    const host = url.hostname.toLowerCase();
    const privateHost = host === 'localhost' || host === '127.0.0.1' || host === '::1'
      || host.endsWith('.internal') || host.endsWith('.local')
      || /^10(?:\.\d{1,3}){3}$/.test(host)
      || /^192\.168(?:\.\d{1,3}){2}$/.test(host)
      || /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(host);
    return privateHost && (url.protocol === 'https:' || (url.protocol === 'http:' && privateHost));
  } catch { return false; }
}

async function generateWithNativeModel({ message, history, knowledge, memories, personality, responseLength }) {
  const baseUrl = String(process.env.ALGO_INFERENCE_URL || '').trim().replace(/\/$/, '');
  const token = String(process.env.ALGO_INFERENCE_TOKEN || '').trim();
  if (!baseUrl && !token) return { configured: false, generated: null };
  if (!baseUrl || !token || !isPrivateInferenceUrl(baseUrl)) {
    const error = new Error('ALGO_NATIVE_PRIVATE_SERVICE_MISCONFIGURED');
    error.code = 'ALGO_NATIVE_PRIVATE_SERVICE_MISCONFIGURED';
    throw error;
  }
  const lower = message.toLocaleLowerCase('fr-FR');
  const relevant = knowledge.map((entry) => {
    const words = Array.isArray(entry.keywords) ? entry.keywords : [];
    const score = words.reduce((sum, word) => sum + (lower.includes(String(word).toLocaleLowerCase('fr-FR')) ? 1 : 0), 0)
      + (lower.includes(String(entry.category || '').toLocaleLowerCase('fr-FR')) ? 1 : 0);
    return { entry, score };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 5)
    .map(({ entry }) => `${entry.title}: ${entry.content}`);
  const messages = [...history.slice(-15).map((item) => ({ role: item.role, content: String(item.text || '').slice(0, 4000) })),
    { role: 'user', content: message }].filter((item) => ['user', 'assistant'].includes(item.role) && item.content);
  const response = await fetch(`${baseUrl}/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages, retrieved_context: relevant, approved_memories: memories,
      personality, response_length: responseLength, max_new_tokens: responseLength === 'detailed' ? 280 : 180 }),
    signal: AbortSignal.timeout(35_000),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.ok !== true || typeof data.reply !== 'string' || !data.reply.trim()) {
    const error = new Error(String(data?.detail || 'ALGO_NATIVE_INFERENCE_FAILED').slice(0, 240));
    error.code = response.status === 503 ? 'ALGO_NATIVE_MODEL_NOT_READY' : 'ALGO_NATIVE_INFERENCE_FAILED';
    error.status = response.status || 503;
    throw error;
  }
  return { configured: true, generated: {
    reply: data.reply.slice(0, 6000), intent: 'native_neural_generation', confidence: null,
    topic: null, sources: relevant.map((item) => item.slice(0, 160)), needsClarification: false,
    contextUsed: relevant.length > 0 || memories.length > 0, engineMode: 'native_neural',
    modelVersion: String(data.model_version || 'unknown'), tokensGenerated: Number(data.tokens_generated || 0),
  } };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise pour synchroniser les conversations ALGO." }, 401);
      const threadResult = await client.query(
        `SELECT id, title, last_topic, created_at, updated_at
           FROM sociality_algo_threads
          WHERE user_id = $1 AND archived_at IS NULL
          ORDER BY updated_at DESC
          LIMIT 1`, [user.id],
      );
      const thread = threadResult.rows[0];
      if (!thread) return json({ ok: true, threadId: null, thread: null, messages: [] });
      const messagesResult = await client.query(
        `SELECT id, role, content, intent, confidence, metadata, created_at
           FROM sociality_algo_messages
          WHERE thread_id = $1 AND user_id = $2
          ORDER BY created_at DESC
          LIMIT 40`, [thread.id, user.id],
      );
      return json({
        ok: true,
        threadId: thread.id,
        thread: { title: thread.title, lastTopic: thread.last_topic, updatedAt: thread.updated_at },
        messages: messagesResult.rows.reverse().map(toMessage),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_HISTORY_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "La mémoire ALGO est momentanément indisponible. Vérifie que la migration V44 est installée.", code: error?.code || "ALGO_STORAGE_ERROR" }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Message ALGO invalide." }, 400); }

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connecte-toi pour utiliser la mémoire synchronisée d'ALGO." }, 401);

      if (body?.action === "new_thread") {
        const id = randomUUID();
        const created = await client.query(
          `INSERT INTO sociality_algo_threads (id, user_id, title)
           VALUES ($1, $2, 'Nouvelle discussion')
           RETURNING id, title, created_at`, [id, user.id],
        );
        return json({ ok: true, threadId: created.rows[0].id, thread: created.rows[0] }, 201);
      }

      const message = String(body?.message || "").trim();
      if (!message || message.length > 4000) {
        return json({ ok: false, error: "Le message doit contenir entre 1 et 4 000 caractères." }, 400);
      }

      const rate = await client.query(
        `SELECT COUNT(*)::int AS count
           FROM sociality_algo_messages
          WHERE user_id = $1 AND role = 'user'
            AND created_at > NOW() - INTERVAL '1 minute'`, [user.id],
      );
      if (Number(rate.rows[0]?.count || 0) >= 20) {
        return json({ ok: false, error: "Tu as envoyé beaucoup de messages en peu de temps. Fais une courte pause puis réessaie." }, 429);
      }

      await client.query("BEGIN");
      let thread;
      if (body?.threadId) {
        const found = await client.query(
          `SELECT id, title, last_topic
             FROM sociality_algo_threads
            WHERE id = $1 AND user_id = $2 AND archived_at IS NULL
            FOR UPDATE`, [String(body.threadId), user.id],
        );
        thread = found.rows[0] || null;
        if (!thread) {
          await client.query("ROLLBACK");
          return json({ ok: false, error: "Cette discussion ALGO n'existe pas ou ne t'appartient pas." }, 404);
        }
      }
      if (!thread) {
        const latest = await client.query(
          `SELECT id, title, last_topic
             FROM sociality_algo_threads
            WHERE user_id = $1 AND archived_at IS NULL
            ORDER BY updated_at DESC
            LIMIT 1
            FOR UPDATE`, [user.id],
        );
        thread = latest.rows[0] || null;
      }
      if (!thread) {
        const created = await client.query(
          `INSERT INTO sociality_algo_threads (id, user_id, title)
           VALUES ($1, $2, $3)
           RETURNING id, title, last_topic`,
          [randomUUID(), user.id, message.slice(0, 110)],
        );
        thread = created.rows[0];
      }

      const historyRows = await client.query(
        `SELECT role, content, intent, metadata
           FROM sociality_algo_messages
          WHERE thread_id = $1 AND user_id = $2
          ORDER BY created_at DESC
          LIMIT 16`, [thread.id, user.id],
      );
      const history = historyRows.rows.reverse().map((row) => ({
        role: row.role,
        text: row.content,
        intent: row.intent,
        topic: row.metadata?.topic || row.intent || null,
      }));
      const knowledgeResult = await client.query(
        `SELECT knowledge_key, title, category, content, keywords, enabled
           FROM sociality_algo_knowledge
          ORDER BY updated_at DESC
          LIMIT 150`,
      );
      // Les connaissances officielles embarquées restent disponibles comme filet de sécurité.
      // Une entrée désactivée dans Neon retire explicitement son équivalent embarqué.
      const knowledgeMap = new Map(BUILTIN_ALGO_KNOWLEDGE.map((entry) => [
        entry.knowledge_key,
        { ...entry, enabled: true },
      ]));
      for (const entry of knowledgeResult.rows) {
        const key = String(entry.knowledge_key || "");
        if (!key) continue;
        if (entry.enabled === false) knowledgeMap.delete(key);
        else knowledgeMap.set(key, entry);
      }
      const knowledge = [...knowledgeMap.values()].filter((entry) => entry.enabled !== false);
      const personality = ["friendly", "professional", "playful", "calm"].includes(body?.personality) ? body.personality : "friendly";
      const responseLength = ["concise", "balanced", "detailed"].includes(body?.responseLength) ? body.responseLength : "balanced";
      const classification = classifyAlgoIntent(message, history);
      const localHandled = body?.localActionOnly === true && body?.localHandled === true;
      const localReply = String(body?.localReply || "").trim().slice(0, 6000);
      let engineMode = 'legacy_fallback';
      let modelVersion = null;
      let generated;
      if (localHandled && localReply) {
        generated = { reply: localReply, intent: "sociality_action", topic: classification.topic, confidence: 1, sources: [], needsClarification: false, engineMode: 'sociality_action' };
        engineMode = 'sociality_action';
      } else {
        let approvedMemories = [];
        try {
          const memoryResult = await client.query(
            `SELECT memory_text FROM public.sociality_algo_user_memory
              WHERE user_id=$1 AND approved=TRUE ORDER BY updated_at DESC LIMIT 10`, [user.id]);
          approvedMemories = memoryResult.rows.map((row) => row.memory_text);
        } catch (memoryError) {
          // V44 chat remains usable during a rolling deployment before V51.
          if (memoryError?.code !== "42P01") throw memoryError;
        }
        const qwenStatus = getAlgoQwenStatus();
        const preferenceResult = await client.query(
          `SELECT preferences FROM sociality_algo_preferences WHERE user_id = $1`, [user.id],
        );
        const qwenConsent = preferenceResult.rows[0]?.preferences?.qwenProviderEnabled === true;
        if (qwenStatus.selected && qwenConsent) {
          const qwen = await generateWithQwen({
            message, history, knowledge, memories: approvedMemories, personality, responseLength,
          });
          if (!qwen.configured) {
            const error = new Error("Qwen est sélectionné mais sa configuration n'est pas complète.");
            error.code = "ALGO_QWEN_CONFIGURATION_INVALID";
            throw error;
          }
          generated = qwen.generated;
          engineMode = 'qwen_cloud';
          modelVersion = qwen.generated.modelVersion;
        } else if (qwenStatus.selected) {
          // Consent not granted: keep the whole request on ALGO Core. Do not call
          // Qwen or another remote inference endpoint on the user's behalf.
          generated = createAlgoReply({ message, history, knowledge, profile: user, personality, responseLength });
          engineMode = 'legacy_fallback';
        } else {
          const native = await generateWithNativeModel({
            message, history, knowledge, memories: approvedMemories, personality, responseLength,
          });
          if (native.configured) {
            generated = native.generated;
            engineMode = 'native_neural';
            modelVersion = native.generated.modelVersion;
          } else {
            generated = createAlgoReply({ message, history, knowledge, profile: user, personality, responseLength });
            engineMode = 'legacy_fallback';
          }
        }
      }
      generated.engineMode = generated.engineMode || engineMode;
      const reply = String(generated.reply || "Je n'ai pas pu construire une réponse fiable. Peux-tu préciser ta demande ?").slice(0, 6000);
      const results = cleanResults(body?.results);
      const userMessageId = randomUUID();
      const assistantMessageId = randomUUID();
      await client.query(
        `INSERT INTO sociality_algo_messages (id, thread_id, user_id, role, content, intent, confidence, metadata)
         VALUES ($1, $2, $3, 'user', $4, $5, $6, '{}'::jsonb)`,
        [userMessageId, thread.id, user.id, message, classification.intent, classification.confidence],
      );
      await client.query(
        `INSERT INTO sociality_algo_messages (id, thread_id, user_id, role, content, intent, confidence, metadata)
         VALUES ($1, $2, $3, 'assistant', $4, $5, $6, $7::jsonb)`,
        [assistantMessageId, thread.id, user.id, reply, generated.intent || classification.intent, Number(generated.confidence ?? classification.confidence), JSON.stringify({
          topic: generated.topic || classification.topic || null,
          sources: Array.isArray(generated.sources) ? generated.sources.slice(0, 3) : [],
          results,
          needsClarification: generated.needsClarification === true,
          dialogueMode: generated.dialogueMode || (generated.intent === "sociality_action" ? "action" : "assistance"),
          contextUsed: generated.contextUsed === true,
          engineVersion: ALGO_CORE_VERSION,
          engineMode: generated.engineMode || engineMode,
          modelVersion,
          tokensGenerated: Number(generated.tokensGenerated || 0),
        })],
      );
      await client.query(
        `UPDATE sociality_algo_threads
            SET title = CASE WHEN title = 'Nouvelle discussion' THEN $2 ELSE title END,
                last_topic = COALESCE($3, last_topic), updated_at = NOW()
          WHERE id = $1 AND user_id = $4`,
        [thread.id, message.slice(0, 110), generated.topic || classification.topic || null, user.id],
      );
      await client.query("COMMIT");
      return json({
        ok: true,
        threadId: thread.id,
        userMessage: { id: userMessageId, role: "user", text: message },
        assistantMessage: { id: assistantMessageId, role: "assistant", text: reply, intent: generated.intent || classification.intent, topic: generated.topic || classification.topic, confidence: generated.confidence ?? classification.confidence, sources: generated.sources || [], results, dialogueMode: generated.dialogueMode || null, contextUsed: generated.contextUsed === true },
        reply,
        engine: engineMode === 'qwen_cloud' ? 'ALGO + QWEN3' : engineMode === 'native_neural' ? 'ALGO NATIVE TRANSFORMER' : engineMode === 'sociality_action' ? 'ALGO SOCIALITY TOOLS' : 'ALGO CORE FALLBACK',
        engineMode,
        modelVersion,
        engineVersion: ALGO_CORE_VERSION,
        persisted: true,
        connectionVerified: engineMode === 'qwen_cloud',
      });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_CHAT_FAILED", { code: error?.code || "UNKNOWN" });
    const missingMigration = error?.code === "42P01" || error?.code === "42703";
    const code = String(error?.code || "ALGO_CHAT_ERROR");
    const qwenUnavailable = code.startsWith("ALGO_QWEN_");
    const nativeUnavailable = code.startsWith("ALGO_NATIVE_") || error?.name === 'TimeoutError';
    const providerError = qwenUnavailable || nativeUnavailable;
    return json({
      ok: false,
      error: missingMigration
        ? "Le schéma ALGO ou V51 n'est pas installé sur Neon. Applique les migrations V44 et V51."
        : qwenUnavailable ? error.message || "Le service Qwen est indisponible ou mal configuré."
          : nativeUnavailable ? "Le moteur neuronal ALGO n'est pas prêt ou ne répond pas. Vérifie son service privé."
            : "ALGO n'a pas pu enregistrer cette conversation. Réessaie dans un instant.",
      code,
    }, providerError ? (Number(error?.status) >= 400 && Number(error?.status) < 600 ? Number(error.status) : 503) : 503);
  }
}

export async function DELETE(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      await client.query("BEGIN");
      await client.query("DELETE FROM sociality_algo_feedback WHERE user_id = $1", [user.id]);
      await client.query("DELETE FROM sociality_algo_threads WHERE user_id = $1", [user.id]);
      await client.query("COMMIT");
      return json({ ok: true, deleted: true });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Impossible d'effacer l'historique ALGO pour le moment." }, 503);
  }
}
