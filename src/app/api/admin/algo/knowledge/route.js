import { db, json, currentUser } from "../../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function isAlgoOwner(user) {
  const role = String(user?.role || "").toLowerCase().replace(/[\s-]+/g, "_");
  return role === "super_admin";
}

function validateEntry(body = {}) {
  const title = String(body.title || "").trim().slice(0, 160);
  const category = String(body.category || "SOCIALITY").trim().slice(0, 60);
  const content = String(body.content || "").trim();
  const keywordsSource = Array.isArray(body.keywords) ? body.keywords : String(body.keywords || "").split(/[,;\n]/);
  const keywords = [...new Set(keywordsSource.map((item) => String(item || "").trim().slice(0, 60)).filter(Boolean))].slice(0, 24);
  if (title.length < 3) return { error: "Le titre doit contenir au moins 3 caractères." };
  if (!content || content.length > 6000) return { error: "Le contenu doit contenir entre 1 et 6 000 caractères." };
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{2,79}$/u.test(String(body.knowledgeKey || ""))) return { error: "La clé doit contenir 3 à 80 caractères : lettres, chiffres, point, tiret ou underscore." };
  return { value: { title, category: category || "SOCIALITY", content, keywords, knowledgeKey: String(body.knowledgeKey).toLowerCase() } };
}

async function requireAlgoOwner(request, client) {
  const user = await currentUser(request, client);
  if (!user) return { response: json({ ok: false, error: "Connexion requise." }, 401) };
  if (!isAlgoOwner(user)) return { response: json({ ok: false, error: "Accès réservé au super-administrateur SOCIALITY." }, 403) };
  return { user };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const access = await requireAlgoOwner(request, client);
      if (access.response) return access.response;
      const [result, metricsResult, feedbackResult] = await Promise.all([
        client.query(
          `SELECT knowledge_key, title, category, content, keywords, enabled, source_type, updated_at
             FROM sociality_algo_knowledge
            ORDER BY enabled DESC, category ASC, title ASC
            LIMIT 250`,
        ),
        client.query(
          `SELECT
             (SELECT COUNT(*) FROM sociality_algo_threads WHERE archived_at IS NULL)::int AS threads,
             (SELECT COUNT(*) FROM sociality_algo_messages)::int AS messages,
             (SELECT COUNT(*) FROM sociality_algo_feedback)::int AS feedback,
             (SELECT COUNT(*) FROM sociality_algo_feedback WHERE rating = 'helpful')::int AS helpful,
             (SELECT COUNT(*) FROM sociality_algo_feedback WHERE rating = 'not_helpful')::int AS needs_review,
             (SELECT COUNT(*) FROM sociality_algo_knowledge WHERE enabled = TRUE)::int AS active_knowledge`,
        ),
        client.query(
          `SELECT f.rating, f.created_at, m.intent, m.metadata->>'topic' AS topic
             FROM sociality_algo_feedback f
             LEFT JOIN sociality_algo_messages m ON m.id = f.message_id
            WHERE f.rating = 'not_helpful'
            ORDER BY f.created_at DESC
            LIMIT 20`,
        ),
      ]);
      return json({ ok: true, entries: result.rows, total: result.rowCount, metrics: metricsResult.rows[0] || {}, feedbackQueue: feedbackResult.rows });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_KNOWLEDGE_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "La base de connaissances ALGO est indisponible. Vérifie la migration V44." }, 503);
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Entrée ALGO invalide." }, 400); }
  const validated = validateEntry(body);
  if (validated.error) return json({ ok: false, error: validated.error }, 400);
  const entry = validated.value;
  try {
    return await db(async (client) => {
      const access = await requireAlgoOwner(request, client);
      if (access.response) return access.response;
      const result = await client.query(
        `INSERT INTO sociality_algo_knowledge
           (knowledge_key, title, category, content, keywords, enabled, source_type, created_by, updated_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5::text[], TRUE, 'admin', $6, $6, NOW(), NOW())
         ON CONFLICT (knowledge_key) DO UPDATE
           SET title = EXCLUDED.title,
               category = EXCLUDED.category,
               content = EXCLUDED.content,
               keywords = EXCLUDED.keywords,
               enabled = TRUE,
               source_type = 'admin',
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()
         RETURNING knowledge_key, title, category, content, keywords, enabled, source_type, updated_at`,
        [entry.knowledgeKey, entry.title, entry.category, entry.content, entry.keywords, access.user.id],
      );
      return json({ ok: true, entry: result.rows[0] }, 201);
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_KNOWLEDGE_POST_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Cette connaissance n'a pas pu être enregistrée." }, 503);
  }
}

export async function PATCH(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Modification ALGO invalide." }, 400); }
  const knowledgeKey = String(body?.knowledgeKey || "").trim().toLowerCase();
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{2,79}$/u.test(knowledgeKey) || typeof body.enabled !== "boolean") {
    return json({ ok: false, error: "Clé ou état de connaissance invalide." }, 400);
  }
  try {
    return await db(async (client) => {
      const access = await requireAlgoOwner(request, client);
      if (access.response) return access.response;
      const result = await client.query(
        `UPDATE sociality_algo_knowledge
            SET enabled = $2, updated_by = $3, updated_at = NOW()
          WHERE knowledge_key = $1
          RETURNING knowledge_key, enabled, updated_at`,
        [knowledgeKey, body.enabled, access.user.id],
      );
      if (!result.rowCount) return json({ ok: false, error: "Connaissance introuvable." }, 404);
      return json({ ok: true, entry: result.rows[0] });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_KNOWLEDGE_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Impossible de modifier cette connaissance." }, 503);
  }
}
